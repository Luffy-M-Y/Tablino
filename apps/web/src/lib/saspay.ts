import "server-only";

import { listOpenPaymentCheckouts, type PaymentCheckoutRow } from "@tablino/db";
import {
  buildCheckoutRequest,
  decideSasPayConfirmation,
  describeSasPayFailure,
  isSasPayId,
  parseCheckoutCreateResponse,
  parseCheckoutSession,
  parseCheckoutStatus,
  parsePaymentVerification,
  resolveSasPayConfig,
  SASPAY_PROVIDER,
  type SasPayConfirmationFailure,
  type SasPaySessionStatus,
} from "@/lib/saspay-payment.mjs";
import { findFirstInBatches } from "@/lib/saspay-webhook-scan.mjs";

// Délai maximal d'un appel à SasPay : au-delà, refus au lieu d'une attente sans fin.
const SASPAY_TIMEOUT_MS = 15_000;

type CallResult = { status: number; body: unknown } | { status: "missing_config" | "network_error" };

function readConfig() {
  const config = resolveSasPayConfig(process.env);
  if (config.ok && config.sandboxInProduction) {
    console.warn(JSON.stringify({ code: "saspay_sandbox_in_production", provider: SASPAY_PROVIDER }));
  }
  return config;
}

async function callSasPay(path: string, init: { method: "GET" | "POST"; body?: unknown }): Promise<CallResult> {
  const config = readConfig();
  if (!config.ok) return { status: "missing_config" };
  try {
    const response = await fetch(config.apiBase + path, {
      method: init.method,
      headers: {
        Authorization: "Bearer " + config.apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(SASPAY_TIMEOUT_MS),
    });
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    return { status: response.status, body };
  } catch {
    return { status: "network_error" };
  }
}

function bodyIfOk(result: CallResult): unknown {
  return typeof result.status === "number" && result.status >= 200 && result.status < 300 && "body" in result
    ? result.body
    : null;
}

function logFailure(code: string, result: CallResult) {
  // Diagnostic sans secret : code HTTP, code d'erreur, noms des champs, hôte de la page reçue.
  console.warn(JSON.stringify({
    code,
    provider: SASPAY_PROVIDER,
    ...describeSasPayFailure(result.status, "body" in result ? result.body : null),
  }));
}

/** Crée une session en page hébergée SasPay (l'étudiant y choisit Orange ou Moov). */
export async function createSasPayCheckout(input: {
  amount: number;
  description: string;
  returnUrl: string;
  customerEmail: string;
  customerName: string | null;
  metadata: { user_id: string; university_id: string; plan: string };
}): Promise<{ ok: true; sessionId: string; checkoutUrl: string } | { ok: false }> {
  const config = readConfig();
  const body = buildCheckoutRequest(input);
  if (!config.ok || body === null) {
    console.warn(JSON.stringify({ code: "payment_checkout_unavailable", provider: SASPAY_PROVIDER }));
    return { ok: false };
  }
  const result = await callSasPay("/checkout-sessions/", { method: "POST", body });
  const checkout = parseCheckoutCreateResponse(bodyIfOk(result), config.environment);
  if (!checkout.ok) logFailure("payment_checkout_failed", result);
  return checkout;
}

async function fetchStatus(sessionId: string): Promise<SasPaySessionStatus | null> {
  const result = await callSasPay("/checkout-sessions/" + encodeURIComponent(sessionId) + "/status/", { method: "GET" });
  const parsed = parseCheckoutStatus(bodyIfOk(result));
  if (!parsed.ok) {
    logFailure("payment_status_failed", result);
    return null;
  }
  return parsed.status;
}

export type SasPayCheckoutConfirmation =
  | { ok: true; transactionId: string; amount: number; plan: string; netAmount: number | null }
  | { ok: false; reason: SasPayConfirmationFailure | "unreachable" };

/**
 * Relit chez SasPay la session, son état et le paiement (seule source de vérité), puis décide.
 * « unreachable » : SasPay injoignable ou réponse illisible ; rien n'est décidé.
 */
export async function confirmSasPayCheckout(input: {
  sessionId: string;
  expected: { userId: string; universityId: string; plan: string; amount: number };
  knownStatus?: SasPaySessionStatus;
}): Promise<SasPayCheckoutConfirmation> {
  if (!isSasPayId(input.sessionId)) return { ok: false, reason: "reference_mismatch" };
  const status = input.knownStatus ?? (await fetchStatus(input.sessionId));
  if (status === null) return { ok: false, reason: "unreachable" };

  // Session non payée, échouée ou d'un autre identifiant : décidé sans autre appel.
  if (status.id !== input.sessionId || status.status !== "PAID" || status.transactionId === null) {
    const early = decideSasPayConfirmation({ sessionId: input.sessionId, session: null, status, payment: null, expected: input.expected });
    return early.ok ? { ok: false, reason: "reference_mismatch" } : early;
  }

  const sessionResult = await callSasPay("/checkout-sessions/" + encodeURIComponent(input.sessionId) + "/", { method: "GET" });
  const session = parseCheckoutSession(bodyIfOk(sessionResult));
  if (!session.ok) {
    logFailure("payment_session_failed", sessionResult);
    return { ok: false, reason: "unreachable" };
  }
  const paymentResult = await callSasPay(
    "/payments/" + encodeURIComponent(status.transactionId) + "/verify/",
    { method: "GET" },
  );
  const payment = parsePaymentVerification(bodyIfOk(paymentResult));
  if (!payment.ok) {
    logFailure("payment_fetch_failed", paymentResult);
    return { ok: false, reason: "unreachable" };
  }
  return decideSasPayConfirmation({
    sessionId: input.sessionId,
    session: session.session,
    status,
    payment: payment.payment,
    expected: input.expected,
  });
}

/**
 * Webhook : retrouve la session ouverte (24 h, 3 par étudiant, 200 au plus) dont la transaction
 * est celle reçue, en relisant l'état des sessions chez SasPay par paquets de 10 ; arrêt à la
 * première qui correspond. « unreachable » si une relecture échoue sans qu'aucune ne corresponde.
 */
export async function findSasPayCheckoutForTransaction(
  transactionId: string,
  now: Date,
): Promise<
  | { found: true; checkout: PaymentCheckoutRow; status: SasPaySessionStatus }
  | { found: false; unreachable: boolean }
> {
  const checkouts = await listOpenPaymentCheckouts({ provider: SASPAY_PROVIDER, now });
  const wanted = transactionId.toLowerCase();
  const search = await findFirstInBatches(
    checkouts,
    (checkout) => fetchStatus(checkout.sessionId),
    (status) => status.transactionId !== null && status.transactionId.toLowerCase() === wanted,
  );
  if (!search.found) return { found: false, unreachable: search.unreachable };
  return { found: true, checkout: search.item, status: search.result };
}
