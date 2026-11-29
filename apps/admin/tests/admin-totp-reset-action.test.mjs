import assert from "node:assert/strict";
import test from "node:test";
import { getAdminTotpResetMessage, runAdminTotpResetAction } from "../src/lib/admin-totp-reset-action.mjs";

const NOW = 1_798_000_000_000;

function makeDeps(overrides = {}) {
  const calls = { verify: [], reset: [] };
  const deps = {
    verifyActorCode: async (input) => { calls.verify.push(input); return { ok: true }; },
    resetTotp: async (input) => { calls.reset.push(input); return { ok: true }; },
    ...overrides,
  };
  return { deps, calls };
}

test("remise à zéro : code du super admin vérifié, puis écriture pour la cible", async () => {
  const { deps, calls } = makeDeps();
  assert.deepEqual(
    await runAdminTotpResetAction({ actorId: "chief", targetId: " uni ", code: "123456", nowMs: NOW, deps }),
    { ok: true, message: "Double authentification remise à zéro. Le compte devra la réactiver à sa prochaine connexion." },
  );
  assert.deepEqual(calls.verify, [{ userId: "chief", code: "123456", nowMs: NOW }]);
  assert.deepEqual(calls.reset, [{ actorId: "chief", targetId: "uni" }]);
});

test("remise à zéro : cible absente ou soi-même, aucun code vérifié", async () => {
  for (const [targetId, message] of [
    ["", "Compte introuvable."],
    [null, "Compte introuvable."],
    ["chief", "Votre propre double authentification ne peut pas être remise à zéro ici."],
  ]) {
    const { deps, calls } = makeDeps();
    assert.deepEqual(await runAdminTotpResetAction({ actorId: "chief", targetId, code: "123456", nowMs: NOW, deps }), { ok: false, message });
    assert.equal(calls.verify.length, 0);
    assert.equal(calls.reset.length, 0);
  }
});

test("remise à zéro : code du super admin refusé, rien n'est écrit", async () => {
  const cases = [
    ["invalid_code", "Code incorrect. Vérifiez l’heure du téléphone et réessayez."],
    ["replayed", "Ce code a déjà servi. Attendez le code suivant."],
    ["rate_limited", "Trop de tentatives. Réessayez dans 15 minutes."],
    ["invalid_format", "Saisissez le code à 6 chiffres de l’application d’authentification ou un code de secours."],
    ["not_enrolled", "Activez d’abord votre propre double authentification sur la page Sécurité du compte."],
    ["not_authorized", "Accès refusé."],
  ];
  for (const [reason, message] of cases) {
    const { deps, calls } = makeDeps({ verifyActorCode: async () => ({ ok: false, reason }) });
    assert.deepEqual(await runAdminTotpResetAction({ actorId: "chief", targetId: "uni", code: "000000", nowMs: NOW, deps }), { ok: false, message });
    assert.equal(calls.reset.length, 0);
  }
});

test("remise à zéro : refus de la base traduits en français", async () => {
  const cases = [
    ["not_allowed", "Accès refusé."],
    ["self_reset", "Votre propre double authentification ne peut pas être remise à zéro ici."],
    ["target_not_found", "Compte introuvable."],
    ["target_revoked", "Ce compte est révoqué."],
    ["target_not_allowed", "La double authentification de ce compte ne peut pas être remise à zéro ici."],
    ["not_enrolled", "Ce compte n’a pas de double authentification."],
    ["invalid_input", "Accès refusé."],
  ];
  for (const [reason, message] of cases) {
    const { deps } = makeDeps({ resetTotp: async () => ({ ok: false, reason }) });
    assert.deepEqual(await runAdminTotpResetAction({ actorId: "chief", targetId: "uni", code: "123456", nowMs: NOW, deps }), { ok: false, message });
  }
  assert.equal(getAdminTotpResetMessage("inconnu"), "Accès refusé.");
});
