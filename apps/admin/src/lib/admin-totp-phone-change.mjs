/**
 * Changement de téléphone de la 2FA admin (/securite).
 * Logique pure : base, chiffrement, limites et vérification de l'ancien code injectés.
 */
import { getAdmin2faMessage, normalizeAdmin2faCode } from "./admin-2fa-gate.mjs";

const MESSAGES = Object.freeze({
  not_enabled: "Activez d’abord la double authentification.",
  no_phone_change: "Aucun changement de téléphone en cours. Recommencez.",
  invalid_new_code: "Code incorrect. Saisissez le code affiché par le nouveau téléphone.",
});

/**
 * @param {string} reason
 * @returns {string}
 */
export function getAdminTotpPhoneChangeMessage(reason) {
  return MESSAGES[reason] ?? getAdmin2faMessage(reason);
}

/**
 * Étape 1 : un code de l'ancien téléphone (ou un code de secours) autorise un nouveau secret en attente.
 * Le secret en clair est renvoyé pour un QR code affiché une seule fois (jamais relu depuis la base).
 * @param {{ userId: string, code: unknown, nowMs: number, deps: import("./admin-totp-phone-change.d.mts").PhoneChangeStartDeps }} input
 * @returns {Promise<{ ok: true, secret: string } | { ok: false, reason: string }>}
 */
export async function runAdminTotpPhoneChangeStart({ userId, code, nowMs, deps }) {
  const key = deps.readKey();
  if (key === null) return { ok: false, reason: "misconfigured" };

  const verified = await deps.verifyCurrentCode({ userId, code, nowMs });
  if (!verified.ok) return { ok: false, reason: verified.reason === "not_enrolled" ? "not_enabled" : verified.reason };

  const secret = deps.generateSecret();
  const started = await deps.startPhoneChange({ userId, pendingSecretEncrypted: deps.encrypt(secret, key) });
  if (started.ok) return { ok: true, secret };
  return { ok: false, reason: started.reason === "not_enabled" ? "not_enabled" : "not_authorized" };
}

/**
 * Étape 2 : un code du nouveau téléphone confirme le changement (le secret en attente devient actif)
 * et 10 nouveaux codes de secours remplacent les anciens, renvoyés une seule fois.
 * @param {{ userId: string, code: unknown, nowMs: number, deps: import("./admin-totp-phone-change.d.mts").PhoneChangeConfirmDeps }} input
 * @returns {Promise<{ ok: true, recoveryCodes: string[] } | { ok: false, reason: string }>}
 */
export async function runAdminTotpPhoneChangeConfirm({ userId, code, nowMs, deps }) {
  const cleanCode = normalizeAdmin2faCode(code);
  if (cleanCode === null) return { ok: false, reason: "invalid_format" };

  const limit = await deps.checkRateLimit(userId);
  if (!limit.allowed) return { ok: false, reason: "rate_limited" };

  const key = deps.readKey();
  if (key === null) return { ok: false, reason: "misconfigured" };

  const state = await deps.getPhoneChange(userId);
  if (!state.ok) return { ok: false, reason: state.reason === "not_enabled" ? "not_enabled" : "not_authorized" };
  if (state.pendingSecretEncrypted === null) return { ok: false, reason: "no_phone_change" };

  const secret = deps.decrypt(state.pendingSecretEncrypted, key);
  if (secret === null) return { ok: false, reason: "unreadable" };

  const verification = deps.verifyCode({ secret, code: cleanCode, nowMs, lastUsedStep: null });
  if (!verification.ok) {
    await deps.recordFailure(userId);
    return { ok: false, reason: "invalid_new_code" };
  }

  const recoveryCodes = deps.generateRecoveryCodes();
  const recoveryCodeHashes = recoveryCodes.map((recoveryCode) => deps.hashRecoveryCode(recoveryCode));
  if (recoveryCodeHashes.some((hash) => hash === null)) return { ok: false, reason: "misconfigured" };

  const confirmed = await deps.confirmPhoneChange({
    userId,
    pendingSecretEncrypted: state.pendingSecretEncrypted,
    step: verification.step,
    recoveryCodeHashes: /** @type {string[]} */ (recoveryCodeHashes),
  });
  if (!confirmed.ok) return { ok: false, reason: confirmed.reason === "not_pending" ? "no_phone_change" : "not_authorized" };

  await deps.resetAttempts(userId);
  return { ok: true, recoveryCodes };
}
