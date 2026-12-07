import { markPaymentCheckoutCompleted, PLAN_CONFIG, recordVerifiedPayment, type Plan } from "@tablino/db";
import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { confirmSasPayCheckout, findSasPayCheckoutForTransaction } from "@/lib/saspay";
import {
  parseWebhookEvent,
  readLimitedText,
  SASPAY_PROVIDER,
  verifyWebhookSignature,
  WEBHOOK_MAX_BYTES,
} from "@/lib/saspay-payment.mjs";

const NO_STORE = { "Cache-Control": "no-store" } as const;
const PLAN: Plan = "premium_pro";

function reply(status: number, body: Record<string, unknown>) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

function log(code: string, extra: Record<string, unknown> = {}) {
  console.warn(JSON.stringify({ code, provider: SASPAY_PROVIDER, ...extra }));
}

// Webhook SasPay (serveur à serveur) : signature et fenêtre de 5 minutes obligatoires.
// Le message ne nomme pas l'étudiant : la session ouverte est retrouvée, puis la session et le
// paiement sont relus chez SasPay ; le contenu du message n'est jamais cru.
export async function POST(request: NextRequest) {
  const secret = process.env.SASPAY_WEBHOOK_SECRET?.trim();
  if (!secret) {
    log("payment_webhook_missing_secret");
    return reply(503, { error: "unavailable" });
  }

  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (declaredLength > WEBHOOK_MAX_BYTES) return reply(413, { error: "too_large" });
  // Lecture en flux coupée à 64 Ko, même sans Content-Length (envoi par morceaux).
  const rawBody = await readLimitedText(request.body, WEBHOOK_MAX_BYTES);
  if (rawBody === null) return reply(413, { error: "too_large" });

  const verified = verifyWebhookSignature({
    rawBody,
    signature: request.headers.get("x-webhook-signature"),
    timestamp: request.headers.get("x-webhook-timestamp"),
    secret,
    now: new Date(),
  });
  if (!verified.ok) {
    log("payment_webhook_refused", { reason: verified.reason });
    if (verified.reason === "invalid_signature") return reply(401, { error: "invalid_signature" });
    if (verified.reason === "missing_secret") return reply(503, { error: "unavailable" });
    return reply(400, { error: verified.reason });
  }

  const { event, transactionId } = parseWebhookEvent(verified.payload);
  // Seul le paiement réussi est traité ; les autres événements (test compris) sont seulement acquittés.
  if (event !== "transaction.success") return reply(200, { received: true });
  if (transactionId === null) {
    log("payment_webhook_refused", { reason: "invalid_reference" });
    return reply(400, { error: "invalid_reference" });
  }

  let found;
  try {
    found = await findSasPayCheckoutForTransaction(transactionId, new Date());
  } catch {
    return reply(503, { error: "unavailable" });
  }
  if (!found.found) {
    // Une relecture a échoué : 503 pour que SasPay renvoie le webhook plus tard.
    if (found.unreachable) return reply(503, { error: "unavailable" });
    log("payment_webhook_ignored", { reason: "checkout_not_found" });
    return reply(200, { received: true });
  }

  const { checkout } = found;
  const decision = await confirmSasPayCheckout({
    sessionId: checkout.sessionId,
    expected: {
      userId: checkout.userId,
      universityId: checkout.universityId,
      plan: PLAN,
      amount: PLAN_CONFIG[PLAN].priceXof,
    },
    knownStatus: found.status,
  });
  if (!decision.ok) {
    if (decision.reason === "unreachable" || decision.reason === "pending") return reply(503, { error: "unavailable" });
    log("payment_webhook_ignored", { reason: decision.reason });
    return reply(200, { received: true });
  }

  const recorded = await recordVerifiedPayment({
    universityId: checkout.universityId,
    userId: checkout.userId,
    plan: decision.plan,
    provider: SASPAY_PROVIDER,
    transactionId: decision.transactionId,
    amountXof: decision.amount,
    netAmountXof: decision.netAmount,
  });
  if (!recorded.ok) {
    log("payment_webhook_record_refused", { reason: recorded.reason });
    return reply(200, { received: true });
  }
  try {
    await markPaymentCheckoutCompleted({
      provider: SASPAY_PROVIDER,
      sessionId: checkout.sessionId,
      transactionId: decision.transactionId,
      now: new Date(),
    });
  } catch {
    log("payment_checkout_mark_failed");
  }

  revalidatePath("/", "layout");
  return reply(200, { received: true });
}
