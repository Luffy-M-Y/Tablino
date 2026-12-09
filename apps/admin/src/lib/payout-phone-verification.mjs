import crypto from "node:crypto";

// Vérification du numéro Mobile Money par WhatsApp (accord du 03/12) : fonctions pures.
// L'université envoie « MYTABLINO <code> » au numéro MyTablino ; le webhook signé de Meta
// transmet le message ; le numéro de l'expéditeur doit être celui saisi.

export const WHATSAPP_CODE_PREFIX = "MYTABLINO";
const CODE_MESSAGE = /^\s*MYTABLINO\s+(\d{6})\s*$/i;
const BURKINA_WA_ID = /^226\d{8}$/;
const MAX_MESSAGES_PER_PAYLOAD = 50;

/** Clé HMAC dérivée de PAYOUT_ENCRYPTION_KEY (usage séparé), ou null si la clé est invalide. */
function deriveHashKey(keyHex) {
  if (typeof keyHex !== "string" || !/^[0-9a-fA-F]{64}$/.test(keyHex)) return null;
  return crypto.createHmac("sha256", Buffer.from(keyHex, "hex")).update("tablino:payout-phone-verification:v1").digest();
}

/**
 * Empreinte HMAC d'un numéro au format +226XXXXXXXX, ou null.
 * @param {unknown} phone
 * @param {unknown} keyHex
 */
export function hashPayoutPhone(phone, keyHex) {
  const key = deriveHashKey(keyHex);
  if (key === null || typeof phone !== "string" || !/^\+226\d{8}$/.test(phone)) return null;
  return crypto.createHmac("sha256", key).update(`phone:${phone}`).digest("hex");
}

/**
 * Empreinte HMAC d'un code de 6 chiffres, ou null.
 * @param {unknown} code
 * @param {unknown} keyHex
 */
export function hashPayoutPhoneCode(code, keyHex) {
  const key = deriveHashKey(keyHex);
  if (key === null || typeof code !== "string" || !/^\d{6}$/.test(code)) return null;
  return crypto.createHmac("sha256", key).update(`code:${code}`).digest("hex");
}

/** Code aléatoire de 6 chiffres (générateur cryptographique). */
export function generatePayoutPhoneCode() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}

/**
 * Lien wa.me vers le numéro MyTablino avec « MYTABLINO <code> » déjà écrit, ou null.
 * @param {unknown} businessNumber numéro international, chiffres seulement (« + » toléré)
 * @param {unknown} code
 */
export function buildWhatsappVerificationLink(businessNumber, code) {
  if (typeof businessNumber !== "string" || typeof code !== "string" || !/^\d{6}$/.test(code)) return null;
  // Numéro copié depuis Meta, ex. « +1 (555) 123-4567 » : espaces, parenthèses, tirets et points retirés.
  const digits = businessNumber.trim().replace(/[\s().-]/g, "").replace(/^\+/, "");
  if (!/^\d{8,15}$/.test(digits)) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(`${WHATSAPP_CODE_PREFIX} ${code}`)}`;
}

/**
 * Lit un corps en flux sans dépasser maxBytes : texte UTF-8, ou null dès que la limite
 * est franchie (lecture arrêtée, même sans en-tête Content-Length ; audit du 09/12, F2).
 * @param {ReadableStream<Uint8Array> | null | undefined} stream
 * @param {number} maxBytes
 * @returns {Promise<string | null>}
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

/**
 * Signature Meta « sha256=<hex> » du corps brut, comparée en temps constant.
 * @param {unknown} rawBody
 * @param {unknown} signatureHeader
 * @param {unknown} appSecret
 */
export function verifyWhatsappSignature(rawBody, signatureHeader, appSecret) {
  if (typeof rawBody !== "string" || typeof signatureHeader !== "string" || typeof appSecret !== "string" || appSecret.length === 0) {
    return false;
  }
  const match = /^sha256=([0-9a-f]{64})$/.exec(signatureHeader.trim());
  if (!match) return false;
  const expected = crypto.createHmac("sha256", appSecret).update(rawBody, "utf8").digest();
  const received = Buffer.from(match[1], "hex");
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}

/**
 * Vérification d'abonnement du webhook par Meta (GET) : renvoie hub.challenge si le jeton
 * correspond, sinon null.
 * @param {URLSearchParams} params
 * @param {unknown} verifyToken
 */
export function readWhatsappSubscriptionChallenge(params, verifyToken) {
  if (typeof verifyToken !== "string" || verifyToken.length === 0) return null;
  const mode = params.get("hub.mode");
  const token = params.get("hub.verify_token");
  const challenge = params.get("hub.challenge");
  if (mode !== "subscribe" || typeof token !== "string" || typeof challenge !== "string") return null;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(challenge)) return null;
  const expected = Buffer.from(verifyToken, "utf8");
  const received = Buffer.from(token, "utf8");
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) return null;
  return challenge;
}

/**
 * Messages de vérification d'une notification WhatsApp : texte « MYTABLINO <6 chiffres> »
 * envoyé depuis un numéro du Burkina (+226). Tout le reste est ignoré.
 * @param {unknown} payload
 * @returns {Array<{ phone: string, code: string }>}
 */
export function extractWhatsappVerificationMessages(payload) {
  const found = [];
  if (payload === null || typeof payload !== "object" || payload.object !== "whatsapp_business_account") return found;
  const entries = Array.isArray(payload.entry) ? payload.entry : [];
  for (const entry of entries) {
    const changes = entry && Array.isArray(entry.changes) ? entry.changes : [];
    for (const change of changes) {
      if (!change || change.field !== "messages") continue;
      const messages = change.value && Array.isArray(change.value.messages) ? change.value.messages : [];
      for (const message of messages) {
        if (found.length >= MAX_MESSAGES_PER_PAYLOAD) return found;
        if (!message || message.type !== "text" || typeof message.from !== "string") continue;
        const body = message.text && typeof message.text.body === "string" ? message.text.body : "";
        const code = CODE_MESSAGE.exec(body)?.[1];
        if (!code || !BURKINA_WA_ID.test(message.from)) continue;
        found.push({ phone: `+${message.from}`, code });
      }
    }
  }
  return found;
}

/** Numéro burkinabè lisible pour le siège : « +226 70 00 00 00 », ou null si le format est inconnu. */
export function formatBurkinaPhoneForDisplay(phone) {
  if (typeof phone !== "string" || !/^\+226\d{8}$/.test(phone)) return null;
  const digits = phone.slice(4);
  return "+226 " + digits.match(/\d{2}/g).join(" ");
}

const PAYOUT_PHONE_DECISION_NOTICES = Object.freeze({
  valide: { kind: "success", text: "Numéro vérifié. L’université a été prévenue par e-mail et peut valider le contrat." },
  "valide-sans-email": { kind: "warning", text: "Numéro vérifié, mais l’e-mail à l’université n’a pas pu partir. Prévenez-la vous-même." },
  refuse: { kind: "success", text: "Demande refusée. L’université voit que le numéro n’a pas été vérifié." },
  deja: { kind: "error", text: "Cette demande a déjà été traitée." },
  erreur: { kind: "error", text: "La décision n’a pas pu être enregistrée. Réessayez." },
});

/** Message de /approvals après une décision sur un numéro (paramètre « numero »), ou null. */
export function parsePayoutPhoneDecisionNotice(params) {
  const raw = params?.numero;
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== "string" || !Object.hasOwn(PAYOUT_PHONE_DECISION_NOTICES, value)) return null;
  return PAYOUT_PHONE_DECISION_NOTICES[value];
}
