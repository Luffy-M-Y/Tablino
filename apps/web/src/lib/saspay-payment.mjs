import { createHmac, timingSafeEqual } from "node:crypto";

// Paiement Pro par SasPay (accord du 07/12) : fonctions pures, sans appel réseau.
// Doc SasPay : l'environnement est choisi par l'adresse de l'API, jamais par la clé.

export const SASPAY_PROVIDER = "saspay";
export const SASPAY_API_BASES = {
  live: "https://api.saspay.me/api/v1",
  sandbox: "https://sandbox-api.saspay.me/api/v1",
};
// Hôte live mesuré le 07/12 (session créée en live) : checkout.saspay.me, et non pay.saspay.me de la doc.
const SASPAY_CHECKOUT_HOSTS = { live: "checkout.saspay.me", sandbox: "sandbox-checkout.saspay.me" };
const SASPAY_KEY_PREFIXES = { live: "sk_live_", sandbox: "sk_test_" };
/** Durée de vie du cookie qui garde la session de paiement en cours : 30 minutes. */
export const PAYMENT_REFERENCE_TTL_SECONDS = 1800;

// Identifiants SasPay : UUID (session de paiement et transaction).
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HOST_PATTERN = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::[0-9]{1,5})?$/i;

/** Identifiant SasPay accepté (UUID ; jamais de « . », séparateur du jeton du cookie). */
export function isSasPayId(value) {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

/**
 * Configuration SasPay (accord du 07/12 : mode live en production).
 * SASPAY_ENVIRONMENT : « live » ou « sandbox ». Hors production, « sandbox » par défaut.
 * En production : « live » exigé, sauf SASPAY_ENVIRONMENT=sandbox exactement (tunnel de test,
 * à retirer à la mise en ligne). La clé doit porter le préfixe de l'environnement choisi.
 * @param {{ NODE_ENV?: string, SASPAY_ENVIRONMENT?: string, SASPAY_API_KEY?: string }} env
 */
export function resolveSasPayConfig(env) {
  const declared = typeof env.SASPAY_ENVIRONMENT === "string" ? env.SASPAY_ENVIRONMENT.trim() : "";
  const production = env.NODE_ENV === "production";
  let environment;
  if (declared === "sandbox") environment = "sandbox";
  else if (declared === "live") environment = "live";
  else environment = production ? "live" : "sandbox";
  const apiKey = typeof env.SASPAY_API_KEY === "string" ? env.SASPAY_API_KEY.trim() : "";
  if (!apiKey.startsWith(SASPAY_KEY_PREFIXES[environment]) || apiKey.length < 16) return { ok: false };
  return {
    ok: true,
    environment,
    apiBase: SASPAY_API_BASES[environment],
    apiKey,
    sandboxInProduction: production && environment === "sandbox",
  };
}

/** Page de paiement hébergée : https, hôte SasPay exact de l'environnement, sans identifiants ni port. */
export function isSasPayCheckoutUrl(value, environment) {
  if (typeof value !== "string" || !Object.hasOwn(SASPAY_CHECKOUT_HOSTS, environment)) return false;
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return url.protocol === "https:"
    && url.hostname === SASPAY_CHECKOUT_HOSTS[environment]
    && url.port === ""
    && url.username === ""
    && url.password === "";
}

/** Demande POST du même site : en-tête Origin présent et de même hôte. */
export function isSameOriginRequest(origin, host) {
  if (typeof origin !== "string" || typeof host !== "string" || host === "") return false;
  try {
    return new URL(origin).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

/** Adresse de retour après paiement, sur l'hôte de l'université ; null si l'hôte est invalide. */
export function buildPaymentReturnUrl(host, secure) {
  if (typeof host !== "string" || !HOST_PATTERN.test(host)) return null;
  return (secure ? "https://" : "http://") + host.toLowerCase() + "/paiement/retour";
}

/** Montant entier en texte décimal attendu par SasPay (499 → « 499.00 ») ; null sinon. */
export function formatSasPayAmount(amount) {
  return Number.isSafeInteger(amount) && amount > 0 ? amount + ".00" : null;
}

/**
 * Corps de création d'une session : 499 F exactement pour l'étudiant, frais déduits de la part
 * de MyTablino (fee_charge_mode DEDUCTED), pays Burkina présélectionné.
 */
export function buildCheckoutRequest({ amount, description, returnUrl, customerEmail, customerName, metadata }) {
  const formatted = formatSasPayAmount(amount);
  if (formatted === null || typeof customerEmail !== "string" || customerEmail === "") return null;
  return {
    amount: formatted,
    currency: "XOF",
    description,
    country: "BF",
    customer_email: customerEmail,
    customer_name: typeof customerName === "string" && customerName.trim() !== "" ? customerName.trim().slice(0, 100) : "Étudiant MyTablino",
    return_url: returnUrl,
    metadata,
    fee_charge_mode: "DEDUCTED",
  };
}

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Enveloppe SasPay { success: true, data } ; objet nu accepté s'il n'a pas de champ success. */
function unwrap(body) {
  if (!isRecord(body)) return null;
  if (body.success === true && isRecord(body.data)) return body.data;
  if (body.success === undefined) return body;
  return null;
}

/**
 * Diagnostic d'un échec SasPay, sans secret ni donnée client : code HTTP, code d'erreur,
 * noms des champs refusés, noms des champs reçus et hôte de la page de paiement.
 */
export function describeSasPayFailure(status, body) {
  const error = isRecord(body) && isRecord(body.error) ? body.error : {};
  const data = unwrap(body) ?? {};
  let checkoutHost = null;
  if (typeof data.checkout_url === "string") {
    try {
      checkoutHost = new URL(data.checkout_url).host;
    } catch {
      checkoutHost = "invalid";
    }
  }
  return {
    status,
    errorCode: typeof error.code === "string" ? error.code.slice(0, 64) : null,
    fields: Object.keys(error).filter((key) => key !== "code" && key !== "message").slice(0, 10).map((key) => key.slice(0, 40)),
    dataKeys: Object.keys(data).slice(0, 30).map((key) => key.slice(0, 40)),
    idValid: isSasPayId(data.id),
    checkoutHost,
  };
}

/** Réponse de création : identifiant de la session et page de paiement SasPay ; refus sinon. */
export function parseCheckoutCreateResponse(body, environment) {
  const data = unwrap(body);
  if (data === null || !isSasPayId(data.id) || !isSasPayCheckoutUrl(data.checkout_url, environment)) return { ok: false };
  return { ok: true, sessionId: data.id, checkoutUrl: data.checkout_url };
}

/** Montant décimal SasPay (« 499.00 ») ou nombre entier ; NaN sinon. */
function parseAmount(value) {
  if (typeof value === "number") return value;
  if (typeof value === "string" && /^[0-9]{1,9}(?:\.[0-9]{1,2})?$/.test(value)) return Number(value);
  return Number.NaN;
}

/** Session relue (GET /checkout-sessions/{id}/) : montant, devise et métadonnées posées par nous. */
export function parseCheckoutSession(body) {
  const data = unwrap(body);
  if (data === null || !isSasPayId(data.id) || typeof data.status !== "string") return { ok: false };
  const metadata = isRecord(data.metadata) ? data.metadata : {};
  return {
    ok: true,
    session: {
      id: data.id,
      status: data.status,
      amount: parseAmount(data.amount),
      currency: typeof data.currency === "string" ? data.currency : null,
      userId: typeof metadata.user_id === "string" ? metadata.user_id : null,
      universityId: typeof metadata.university_id === "string" ? metadata.university_id : null,
      plan: typeof metadata.plan === "string" ? metadata.plan : null,
    },
  };
}

/** État léger d'une session (GET /checkout-sessions/{id}/status/) : statut et transaction. */
export function parseCheckoutStatus(body) {
  const data = unwrap(body);
  if (data === null || !isSasPayId(data.id) || typeof data.status !== "string") return { ok: false };
  return {
    ok: true,
    status: {
      id: data.id,
      status: data.status,
      transactionId: isSasPayId(data.transaction_id) ? data.transaction_id : null,
    },
  };
}

/** Paiement relu (GET /payments/{id}/verify/) : statut, montants et frais. */
export function parsePaymentVerification(body) {
  const data = unwrap(body);
  if (data === null || !isSasPayId(data.id) || typeof data.status !== "string") return { ok: false };
  return {
    ok: true,
    payment: {
      id: data.id,
      status: data.status,
      requestedAmount: parseAmount(data.requested_amount),
      debitedAmount: parseAmount(data.debited_amount),
      feeChargeMode: typeof data.fee_charge_mode === "string" ? data.fee_charge_mode : null,
      clientFee: parseAmount(data.client_fee),
      netAmount: parseAmount(data.net_amount),
      currency: typeof data.currency === "string" ? data.currency : null,
    },
  };
}

/**
 * Décision sur une session et son paiement relus chez SasPay (seule source de vérité).
 * Validé seulement si : même session, payée, transaction réussie, XOF, 499 F demandés et
 * débités, frais déduits de la part de MyTablino (DEDUCTED), même étudiant, université et offre.
 * Mesuré le 07/12 en bac à sable : en mode DEDUCTED, client_fee porte les frais retirés du net
 * (53 F pour 999 F débités) ; seuls le mode et le montant débité disent ce que l'étudiant paie.
 */
export function decideSasPayConfirmation({ sessionId, session, status, payment, expected }) {
  if (!isRecord(status) || status.id !== sessionId) return { ok: false, reason: "reference_mismatch" };
  if (status.status === "PENDING" || (status.status === "PAID" && status.transactionId === null)) {
    return { ok: false, reason: "pending" };
  }
  if (status.status !== "PAID") return { ok: false, reason: "failed" };
  if (!isRecord(session) || session.id !== sessionId) return { ok: false, reason: "reference_mismatch" };
  if (session.userId !== expected.userId || session.universityId !== expected.universityId) {
    return { ok: false, reason: "owner_mismatch" };
  }
  if (session.plan !== expected.plan) return { ok: false, reason: "plan_mismatch" };
  if (!isRecord(payment) || payment.id !== status.transactionId) return { ok: false, reason: "reference_mismatch" };
  if (payment.status === "PENDING") return { ok: false, reason: "pending" };
  if (payment.status !== "SUCCESS") return { ok: false, reason: "failed" };
  if (payment.currency !== "XOF" || (session.currency !== null && session.currency !== "XOF")) {
    return { ok: false, reason: "currency_mismatch" };
  }
  if (
    session.amount !== expected.amount
    || payment.requestedAmount !== expected.amount
    || payment.debitedAmount !== expected.amount
  ) {
    return { ok: false, reason: "amount_mismatch" };
  }
  if (payment.feeChargeMode !== "DEDUCTED") return { ok: false, reason: "client_fee" };
  return {
    ok: true,
    transactionId: payment.id,
    amount: expected.amount,
    plan: expected.plan,
    netAmount: resolveNetAmount(payment.netAmount, expected.amount),
  };
}

/**
 * Net reçu par MyTablino (accord du 07/12 : part de l'université sur le net). Entier entre 1 et le
 * montant payé ; sinon null, et la part reste calculée sur le brut (le paiement n'est jamais perdu).
 */
export function resolveNetAmount(netAmount, amount) {
  return Number.isSafeInteger(netAmount) && netAmount > 0 && netAmount <= amount ? netAmount : null;
}

/** Fenêtre d'un webhook SasPay : 5 minutes avant ou après l'heure du serveur. */
export const WEBHOOK_TOLERANCE_SECONDS = 300;
/** Taille maximale du corps d'un webhook : 64 Ko. */
export const WEBHOOK_MAX_BYTES = 65_536;

const SIGNATURE_PATTERN = /^[0-9a-f]{64}$/i;
const TIMESTAMP_PATTERN = /^[0-9]{1,12}$/;

/**
 * Lit un corps en flux sans dépasser maxBytes : texte UTF-8, ou null dès que la limite
 * est franchie (lecture arrêtée, même sans en-tête Content-Length).
 */
export async function readLimitedText(stream, maxBytes) {
  if (stream === null || stream === undefined) return "";
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString("utf8");
}

function sameHex(expected, received) {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(received.toLowerCase(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Webhook SasPay : HMAC-SHA256 hexadécimal de « timestamp.corps brut », comparé en temps
 * constant, puis fenêtre de 5 minutes (secondes Unix). Corps JSON objet exigé.
 */
export function verifyWebhookSignature({ rawBody, signature, timestamp, secret, now }) {
  if (typeof secret !== "string" || secret === "") return { ok: false, reason: "missing_secret" };
  if (typeof rawBody !== "string" || typeof signature !== "string" || typeof timestamp !== "string"
    || !SIGNATURE_PATTERN.test(signature) || !TIMESTAMP_PATTERN.test(timestamp)) {
    return { ok: false, reason: "invalid_signature" };
  }
  const expected = createHmac("sha256", secret).update(timestamp + "." + rawBody).digest("hex");
  if (!sameHex(expected, signature)) return { ok: false, reason: "invalid_signature" };
  const age = Math.floor(now.getTime() / 1000) - Number(timestamp);
  if (Math.abs(age) > WEBHOOK_TOLERANCE_SECONDS) return { ok: false, reason: "stale_timestamp" };
  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    payload = undefined;
  }
  if (!isRecord(payload)) return { ok: false, reason: "invalid_body" };
  return { ok: true, payload };
}

/** Événement d'un webhook : type et identifiant de la transaction (null si absent ou invalide). */
export function parseWebhookEvent(payload) {
  const event = isRecord(payload) && typeof payload.event === "string" ? payload.event : null;
  const data = isRecord(payload) && isRecord(payload.data) ? payload.data : {};
  return { event, transactionId: isSasPayId(data.id) ? data.id.toLowerCase() : null };
}

function sign(payload, secret) {
  return createHmac("sha256", secret).update("tablino-saspay-session:" + payload).digest("base64url");
}

/** Jeton du cookie : session, étudiant et expiration, signés (HMAC-SHA256). */
export function createPaymentReferenceToken({ reference, userId, now, secret }) {
  if (!isSasPayId(reference) || !UUID_PATTERN.test(userId ?? "") || typeof secret !== "string" || secret === "") {
    return null;
  }
  const expiresAt = Math.floor(now.getTime() / 1000) + PAYMENT_REFERENCE_TTL_SECONDS;
  const payload = reference + "." + userId.toLowerCase() + "." + expiresAt;
  return payload + "." + sign(payload, secret);
}

/** Session du jeton si la signature, l'étudiant et l'expiration sont valides ; null sinon. */
export function verifyPaymentReferenceToken(token, { userId, now, secret }) {
  if (typeof token !== "string" || typeof secret !== "string" || secret === "" || typeof userId !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 4) return null;
  const [reference, tokenUserId, expiresAtText, signature] = parts;
  const payload = reference + "." + tokenUserId + "." + expiresAtText;
  const expected = Buffer.from(sign(payload, secret));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
  if (!isSasPayId(reference) || tokenUserId !== userId.toLowerCase()) return null;
  const expiresAt = Number(expiresAtText);
  if (!Number.isInteger(expiresAt) || expiresAt <= Math.floor(now.getTime() / 1000)) return null;
  return reference;
}
