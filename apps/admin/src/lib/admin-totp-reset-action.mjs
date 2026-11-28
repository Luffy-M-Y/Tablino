/**
 * Remise à zéro de la 2FA d'un admin par le super admin.
 * Logique pure : vérification du code du super admin et écriture en base injectées.
 */
import { getAdmin2faMessage } from "./admin-2fa-gate.mjs";

const MESSAGES = Object.freeze({
  success: "Double authentification remise à zéro. Le compte devra la réactiver à sa prochaine connexion.",
  invalid_target: "Compte introuvable.",
  self_reset: "Votre propre double authentification ne peut pas être remise à zéro ici.",
  actor_not_enrolled: "Activez d’abord votre propre double authentification sur la page Sécurité du compte.",
  not_allowed: "Accès refusé.",
  target_not_found: "Compte introuvable.",
  target_revoked: "Ce compte est révoqué.",
  target_not_allowed: "La double authentification de ce compte ne peut pas être remise à zéro ici.",
  not_enrolled: "Ce compte n’a pas de double authentification.",
});

/**
 * @param {string} reason
 * @returns {string}
 */
export function getAdminTotpResetMessage(reason) {
  return MESSAGES[reason] ?? MESSAGES.not_allowed;
}

/**
 * @param {{
 *   actorId: string,
 *   targetId: unknown,
 *   code: unknown,
 *   nowMs: number,
 *   deps: import("./admin-totp-reset-action.d.mts").AdminTotpResetActionDeps,
 * }} input
 * @returns {Promise<{ ok: boolean, message: string }>}
 */
export async function runAdminTotpResetAction({ actorId, targetId, code, nowMs, deps }) {
  const target = typeof targetId === "string" && targetId.trim() ? targetId.trim() : null;
  if (target === null) return { ok: false, message: MESSAGES.invalid_target };
  if (target === actorId) return { ok: false, message: MESSAGES.self_reset };

  // Code de l'application d'authentification (ou code de secours) du super admin lui-même.
  const verified = await deps.verifyActorCode({ userId: actorId, code, nowMs });
  if (!verified.ok) {
    return {
      ok: false,
      message: verified.reason === "not_enrolled" ? MESSAGES.actor_not_enrolled : getAdmin2faMessage(verified.reason),
    };
  }

  const result = await deps.resetTotp({ actorId, targetId: target });
  if (result.ok) return { ok: true, message: MESSAGES.success };
  return { ok: false, message: getAdminTotpResetMessage(result.reason) };
}
