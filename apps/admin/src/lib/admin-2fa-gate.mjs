/**
 * Étape 2FA de la connexion admin, avant toute session.
 * Logique pure : les accès à la base, au chiffrement et aux limites sont injectés.
 */

const MESSAGES = Object.freeze({
  expired: "Étape expirée. Reconnectez-vous.",
  rate_limited: "Trop de tentatives. Réessayez dans 15 minutes.",
  invalid_format: "Saisissez le code à 6 chiffres de l’application d’authentification ou un code de secours.",
  misconfigured: "Double authentification indisponible : configuration du serveur incomplète.",
  not_authorized: "Accès refusé.",
  not_enrolled: "Activation expirée. Recommencez l’activation.",
  unreadable: "Activation illisible. Recommencez l’activation.",
  invalid_code: "Code incorrect. Vérifiez l’heure du téléphone et réessayez.",
  replayed: "Ce code a déjà servi. Attendez le code suivant.",
  already_enabled: "La double authentification est déjà active.",
});

/**
 * @param {keyof typeof MESSAGES} reason
 * @returns {string}
 */
export function getAdmin2faMessage(reason) {
  return MESSAGES[reason] ?? MESSAGES.not_authorized;
}

/**
 * @param {unknown} code
 * @returns {string | null} 6 chiffres sans espaces, ou null
 */
export function normalizeAdmin2faCode(code) {
  if (typeof code !== "string") return null;
  const clean = code.replace(/\s/g, "");
  return /^[0-9]{6}$/.test(clean) ? clean : null;
}

/**
 * Nouveaux codes de secours et leurs empreintes ; null si une empreinte manque.
 * @param {{ generateRecoveryCodes: () => string[], hashRecoveryCode: (code: string) => string | null }} deps
 * @returns {{ codes: string[], hashes: string[] } | null}
 */
function createRecoveryCodes(deps) {
  const codes = deps.generateRecoveryCodes();
  const hashes = codes.map((code) => deps.hashRecoveryCode(code));
  if (codes.length === 0 || hashes.some((hash) => hash === null)) return null;
  return { codes, hashes: /** @type {string[]} */ (hashes) };
}

/**
 * Vérifie le code : activation en attente (premier code, codes de secours créés),
 * 2FA active (anti-rejeu en base) ou code de secours (usage unique, 2FA active seulement).
 * allowEnrollment = false : une activation en attente est refusée (vérification d'identité sur /securite).
 * @param {{ userId: string | null, code: unknown, nowMs: number, deps: import("./admin-2fa-gate.d.mts").Admin2faVerificationDeps, allowEnrollment?: boolean }} input
 * @returns {Promise<{ ok: true, recoveryCodes: string[] | null } | { ok: false, reason: string }>}
 */
export async function runAdmin2faVerification({ userId, code, nowMs, deps, allowEnrollment = true }) {
  if (typeof userId !== "string" || userId.length === 0) return { ok: false, reason: "expired" };
  const cleanCode = normalizeAdmin2faCode(code);
  const recoveryCodeHash = cleanCode === null && typeof code === "string" ? deps.hashRecoveryCode(code) : null;
  if (cleanCode === null && recoveryCodeHash === null) return { ok: false, reason: "invalid_format" };

  const limit = await deps.checkRateLimit(userId);
  if (!limit.allowed) return { ok: false, reason: "rate_limited" };

  if (recoveryCodeHash !== null) {
    const consumed = await deps.consumeRecoveryCode({ userId, codeHash: recoveryCodeHash });
    if (!consumed.ok) {
      if (consumed.reason === "invalid_code" || consumed.reason === "not_enabled") {
        await deps.recordFailure(userId);
        return { ok: false, reason: "invalid_code" };
      }
      return { ok: false, reason: "not_authorized" };
    }
    await deps.resetAttempts(userId);
    return { ok: true, recoveryCodes: null };
  }

  const key = deps.readKey();
  if (key === null) return { ok: false, reason: "misconfigured" };

  const state = await deps.getLoginState(userId);
  if (!state.ok) return { ok: false, reason: "not_authorized" };
  if (state.status === "none") return { ok: false, reason: "not_enrolled" };
  if (state.status === "pending" && !allowEnrollment) return { ok: false, reason: "not_enrolled" };

  const secret = deps.decrypt(state.secretEncrypted, key);
  if (secret === null) return { ok: false, reason: "unreadable" };

  const lastUsedStep = state.status === "enabled" ? state.lastUsedStep : null;
  const verification = deps.verifyCode({ secret, code: cleanCode, nowMs, lastUsedStep });
  if (!verification.ok) {
    await deps.recordFailure(userId);
    return { ok: false, reason: "invalid_code" };
  }

  const input = { userId, secretEncrypted: state.secretEncrypted, step: verification.step };
  let recoveryCodes = null;
  if (state.status === "pending") {
    const created = createRecoveryCodes(deps);
    if (created === null) return { ok: false, reason: "misconfigured" };
    const confirmed = await deps.confirmEnrollment({ ...input, recoveryCodeHashes: created.hashes });
    if (!confirmed.ok) {
      return { ok: false, reason: confirmed.reason === "not_pending" ? "not_enrolled" : "not_authorized" };
    }
    recoveryCodes = created.codes;
  } else {
    const recorded = await deps.recordLogin(input);
    if (!recorded.ok) {
      if (recorded.reason === "replayed") {
        await deps.recordFailure(userId);
        return { ok: false, reason: "replayed" };
      }
      return { ok: false, reason: "not_authorized" };
    }
  }

  await deps.resetAttempts(userId);
  return { ok: true, recoveryCodes };
}

/**
 * Nouveaux codes de secours d'une 2FA active, après un code TOTP ou un code de secours valide.
 * Les anciens codes sont remplacés.
 * @param {{ userId: string | null, code: unknown, nowMs: number, deps: import("./admin-2fa-gate.d.mts").Admin2faRegenerationDeps }} input
 * @returns {Promise<{ ok: true, recoveryCodes: string[] } | { ok: false, reason: string }>}
 */
export async function runAdmin2faRecoveryCodesRegeneration({ userId, code, nowMs, deps }) {
  const verified = await runAdmin2faVerification({ userId, code, nowMs, deps, allowEnrollment: false });
  if (!verified.ok) return verified;
  const created = createRecoveryCodes(deps);
  if (created === null) return { ok: false, reason: "misconfigured" };
  const replaced = await deps.replaceRecoveryCodes({ userId: /** @type {string} */ (userId), codeHashes: created.hashes });
  if (!replaced.ok) {
    return { ok: false, reason: replaced.reason === "not_enabled" ? "not_enrolled" : "not_authorized" };
  }
  return { ok: true, recoveryCodes: created.codes };
}

/**
 * Lance l'activation avant session : nouveau secret chiffré, jamais sur une 2FA active.
 * @param {{ userId: string | null, deps: import("./admin-2fa-gate.d.mts").Admin2faEnrollmentDeps }} input
 * @returns {Promise<{ ok: true } | { ok: false, reason: string }>}
 */
export async function runAdmin2faEnrollmentStart({ userId, deps }) {
  if (typeof userId !== "string" || userId.length === 0) return { ok: false, reason: "expired" };
  const key = deps.readKey();
  if (key === null) return { ok: false, reason: "misconfigured" };
  const result = await deps.startEnrollment({ userId, secretEncrypted: deps.encrypt(deps.generateSecret(), key) });
  if (result.ok) return { ok: true };
  return { ok: false, reason: result.reason === "already_enabled" ? "already_enabled" : "not_authorized" };
}
