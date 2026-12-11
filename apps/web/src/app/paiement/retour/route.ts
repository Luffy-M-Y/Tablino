import { markPaymentCheckoutCompleted, PLAN_CONFIG, recordVerifiedPayment, type Plan } from "@tablino/db";
import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { getStudentSessionUser } from "@/lib/authorization";
import { confirmSasPayCheckout } from "@/lib/saspay";
import { SASPAY_PROVIDER, verifyPaymentReferenceToken } from "@/lib/saspay-payment.mjs";
import { getPaymentCookieConfig, getPaymentCookieSecret } from "../payment-cookie";

const NO_STORE = { "Cache-Control": "no-store" } as const;
const PLAN: Plan = "premium_pro";

type Outcome = "ok" | "attente" | "echec" | "introuvable" | "erreur";

function redirectTo(location: string, clearCookie: boolean) {
  // Location relatif : même hôte que la demande (règle 35).
  const response = new NextResponse(null, { status: 303, headers: { ...NO_STORE, Location: location } });
  if (clearCookie) {
    const cookie = getPaymentCookieConfig();
    response.cookies.set(cookie.name, "", { ...cookie.options, maxAge: 0 });
  }
  return response;
}

function finish(outcome: Outcome, clearCookie: boolean) {
  return redirectTo("/choisir-acces?paiement=" + outcome, clearCookie);
}

// Retour de SasPay après paiement : la session et le paiement sont relus chez SasPay avant tout enregistrement.
export async function GET(request: NextRequest) {
  const user = await getStudentSessionUser();
  if (user === null) return redirectTo("/connexion", false);
  if (user.universityId === null) return finish("erreur", true);

  const cookie = getPaymentCookieConfig();
  const sessionId = verifyPaymentReferenceToken(request.cookies.get(cookie.name)?.value, {
    userId: user.id,
    now: new Date(),
    secret: getPaymentCookieSecret(),
  });
  if (sessionId === null) return finish("introuvable", true);

  const decision = await confirmSasPayCheckout({
    sessionId,
    expected: { userId: user.id, universityId: user.universityId, plan: PLAN, amount: PLAN_CONFIG[PLAN].priceXof },
  });
  if (!decision.ok) {
    // SasPay injoignable ou paiement en cours : le cookie reste, l'étudiant peut vérifier de nouveau.
    if (decision.reason === "unreachable" || decision.reason === "pending") return finish("attente", false);
    if (decision.reason === "failed") return finish("echec", true);
    console.warn(JSON.stringify({ code: "payment_confirmation_refused", provider: SASPAY_PROVIDER, reason: decision.reason }));
    return finish("erreur", true);
  }

  const recorded = await recordVerifiedPayment({
    universityId: user.universityId,
    userId: user.id,
    plan: decision.plan,
    provider: SASPAY_PROVIDER,
    transactionId: decision.transactionId,
    amountXof: decision.amount,
    netAmountXof: decision.netAmount,
  });
  if (!recorded.ok) {
    console.warn(JSON.stringify({ code: "payment_record_refused", provider: SASPAY_PROVIDER, reason: recorded.reason }));
    return finish("erreur", true);
  }
  await markCompleted(sessionId, decision.transactionId);

  revalidatePath("/", "layout");
  return finish("ok", true);
}

/** Session terminée : le webhook ne la relit plus. Un échec ne remet pas en cause le paiement. */
async function markCompleted(sessionId: string, transactionId: string) {
  try {
    await markPaymentCheckoutCompleted({ provider: SASPAY_PROVIDER, sessionId, transactionId, now: new Date() });
  } catch {
    console.warn(JSON.stringify({ code: "payment_checkout_mark_failed", provider: SASPAY_PROVIDER }));
  }
}
