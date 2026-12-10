import { createHmac, timingSafeEqual } from "node:crypto";

// Liaison du retour Google au navigateur qui a lancé la connexion (audit du 10/12).
// Au départ, l'hôte de l'université pose un cookie dérivé du ticket ; l'hôte central
// pose le même cookie chez lui en consommant ce ticket. Au transfert, l'hôte central
// signe le code avec cette valeur ; au retour, l'hôte de l'université refuse le code
// si la signature ne correspond pas à SON cookie. Un lien de retour ouvert par un
// autre navigateur (connexion forcée) est donc refusé.

export const OAUTH_RETURN_BINDING_COOKIE_NAME = "tablino-oauth-bind";
export const OAUTH_RETURN_BINDING_PATH = "/auth-central";
export const OAUTH_RETURN_BINDING_MAX_AGE_SECONDS = 15 * 60;
export const OAUTH_RETURN_BINDING_PARAM = "binding";

const KEY_LABEL = "tablino:oauth-return-binding:v1";
const VALUE_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function deriveKey(secret) {
  return createHmac("sha256", secret).update(KEY_LABEL).digest();
}

function isUsableSecret(secret) {
  return typeof secret === "string" && secret.length > 0;
}

/** Valeur du cookie de liaison pour un ticket de départ ; null si une entrée manque. */
export function createOauthReturnBinding(ticket, secret) {
  if (typeof ticket !== "string" || ticket.length === 0 || !isUsableSecret(secret)) return null;
  return createHmac("sha256", deriveKey(secret)).update(`ticket:${ticket}`).digest("base64url");
}

/** Forme attendue d'une valeur de liaison ou d'une signature (43 caractères base64url). */
export function isOauthReturnBindingValue(value) {
  return typeof value === "string" && VALUE_PATTERN.test(value);
}

/** Signature du code de transfert avec la liaison ; null si une entrée est invalide. */
export function signOauthReturnCode(code, binding, secret) {
  if (typeof code !== "string" || code.length === 0) return null;
  if (!isOauthReturnBindingValue(binding) || !isUsableSecret(secret)) return null;
  return createHmac("sha256", deriveKey(secret)).update(`return:${code}:${binding}`).digest("base64url");
}

/** Vrai seulement si la signature reçue correspond au code et au cookie de ce navigateur. */
export function verifyOauthReturnCode({ code, binding, signature, secret }) {
  if (!isOauthReturnBindingValue(signature)) return false;
  const expected = signOauthReturnCode(code, binding, secret);
  if (expected === null) return false;
  const expectedBytes = Buffer.from(expected, "base64url");
  const receivedBytes = Buffer.from(signature, "base64url");
  return expectedBytes.length === receivedBytes.length && timingSafeEqual(expectedBytes, receivedBytes);
}

/** Ajoute la signature à l'adresse de retour déjà construite (?code=…). */
export function appendOauthReturnSignature(url, signature) {
  if (typeof url !== "string" || url.length === 0 || !isOauthReturnBindingValue(signature)) return null;
  return `${url}&${OAUTH_RETURN_BINDING_PARAM}=${signature}`;
}

/** Attributs du cookie de liaison (pose ou effacement). */
export function getOauthReturnBindingCookieOptions(secure) {
  return {
    httpOnly: true,
    sameSite: "lax",
    path: OAUTH_RETURN_BINDING_PATH,
    maxAge: OAUTH_RETURN_BINDING_MAX_AGE_SECONDS,
    secure: secure === true,
  };
}

/** En-tête Set-Cookie brut, pour une Response construite à la main. */
export function serializeOauthReturnBindingCookie(value, secure) {
  const attributes = [
    `${OAUTH_RETURN_BINDING_COOKIE_NAME}=${value}`,
    `Max-Age=${OAUTH_RETURN_BINDING_MAX_AGE_SECONDS}`,
    `Path=${OAUTH_RETURN_BINDING_PATH}`,
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (secure === true) attributes.push("Secure");
  return attributes.join("; ");
}
