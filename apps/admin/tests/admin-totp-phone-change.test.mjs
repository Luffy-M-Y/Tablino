import assert from "node:assert/strict";
import test from "node:test";
import {
  getAdminTotpPhoneChangeMessage,
  runAdminTotpPhoneChangeConfirm,
  runAdminTotpPhoneChangeStart,
} from "../src/lib/admin-totp-phone-change.mjs";

const KEY = "cle";
const NOW = 1_798_000_000_000;
const CODES = Array.from({ length: 10 }, (_, index) => `CODE-${index}`);

function makeStartDeps(overrides = {}) {
  const calls = { verify: [], start: [] };
  const deps = {
    readKey: () => KEY,
    verifyCurrentCode: async (input) => { calls.verify.push(input); return { ok: true }; },
    generateSecret: () => "NEWSECRET",
    encrypt: (secret, key) => `enc(${secret},${key})`,
    startPhoneChange: async (input) => { calls.start.push(input); return { ok: true }; },
    ...overrides,
  };
  return { deps, calls };
}

function makeConfirmDeps(overrides = {}) {
  const calls = { failures: 0, resets: 0, verify: [], confirm: [] };
  const deps = {
    checkRateLimit: async () => ({ allowed: true }),
    recordFailure: async () => { calls.failures += 1; },
    resetAttempts: async () => { calls.resets += 1; },
    readKey: () => KEY,
    getPhoneChange: async () => ({ ok: true, pendingSecretEncrypted: "v1:new" }),
    decrypt: (value, key) => (value === "v1:new" && key === KEY ? "NEWSECRET" : null),
    verifyCode: (input) => {
      calls.verify.push(input);
      return input.code === "654321" ? { ok: true, step: 77 } : { ok: false };
    },
    generateRecoveryCodes: () => CODES,
    hashRecoveryCode: (code) => `h(${code})`,
    confirmPhoneChange: async (input) => { calls.confirm.push(input); return { ok: true }; },
    ...overrides,
  };
  return { deps, calls };
}

// ─── Étape 1 : ancien code ────────────────────────────────────────────────────

test("téléphone, étape 1 : ancien code vérifié, nouveau secret chiffré en attente et renvoyé une fois", async () => {
  const { deps, calls } = makeStartDeps();
  assert.deepEqual(await runAdminTotpPhoneChangeStart({ userId: "u1", code: "123456", nowMs: NOW, deps }), { ok: true, secret: "NEWSECRET" });
  assert.deepEqual(calls.verify, [{ userId: "u1", code: "123456", nowMs: NOW }]);
  assert.deepEqual(calls.start, [{ userId: "u1", pendingSecretEncrypted: "enc(NEWSECRET,cle)" }]);
});

test("téléphone, étape 1 : clé absente, aucun code consommé", async () => {
  const { deps, calls } = makeStartDeps({ readKey: () => null });
  assert.deepEqual(await runAdminTotpPhoneChangeStart({ userId: "u1", code: "123456", nowMs: NOW, deps }), { ok: false, reason: "misconfigured" });
  assert.equal(calls.verify.length, 0);
});

test("téléphone, étape 1 : ancien code refusé, rien n'est écrit", async () => {
  for (const [reason, expected] of [
    ["invalid_code", "invalid_code"],
    ["replayed", "replayed"],
    ["rate_limited", "rate_limited"],
    ["invalid_format", "invalid_format"],
    ["not_enrolled", "not_enabled"],
    ["not_authorized", "not_authorized"],
  ]) {
    const { deps, calls } = makeStartDeps({ verifyCurrentCode: async () => ({ ok: false, reason }) });
    assert.deepEqual(await runAdminTotpPhoneChangeStart({ userId: "u1", code: "000000", nowMs: NOW, deps }), { ok: false, reason: expected });
    assert.equal(calls.start.length, 0);
  }
});

test("téléphone, étape 1 : refus de la base", async () => {
  for (const [dbReason, reason] of [["not_enabled", "not_enabled"], ["not_authorized", "not_authorized"], ["invalid_input", "not_authorized"]]) {
    const { deps } = makeStartDeps({ startPhoneChange: async () => ({ ok: false, reason: dbReason }) });
    assert.deepEqual(await runAdminTotpPhoneChangeStart({ userId: "u1", code: "123456", nowMs: NOW, deps }), { ok: false, reason });
  }
});

// ─── Étape 2 : nouveau code ───────────────────────────────────────────────────

test("téléphone, étape 2 : code du nouveau téléphone, secret et codes de secours remplacés, essais remis à zéro", async () => {
  const { deps, calls } = makeConfirmDeps();
  assert.deepEqual(
    await runAdminTotpPhoneChangeConfirm({ userId: "u1", code: " 654 321 ", nowMs: NOW, deps }),
    { ok: true, recoveryCodes: CODES },
  );
  assert.deepEqual(calls.verify, [{ secret: "NEWSECRET", code: "654321", nowMs: NOW, lastUsedStep: null }]);
  assert.deepEqual(calls.confirm, [{
    userId: "u1",
    pendingSecretEncrypted: "v1:new",
    step: 77,
    recoveryCodeHashes: CODES.map((code) => `h(${code})`),
  }]);
  assert.equal(calls.resets, 1);
  assert.equal(calls.failures, 0);
});

test("téléphone, étape 2 : format invalide (code de secours refusé) ou limite atteinte, aucun code vérifié", async () => {
  for (const code of ["12345", "ABCD-EFGH-IJKL-MNOP", null]) {
    const { deps, calls } = makeConfirmDeps();
    assert.deepEqual(await runAdminTotpPhoneChangeConfirm({ userId: "u1", code, nowMs: NOW, deps }), { ok: false, reason: "invalid_format" });
    assert.equal(calls.verify.length, 0);
  }
  const { deps, calls } = makeConfirmDeps({ checkRateLimit: async () => ({ allowed: false }) });
  assert.deepEqual(await runAdminTotpPhoneChangeConfirm({ userId: "u1", code: "654321", nowMs: NOW, deps }), { ok: false, reason: "rate_limited" });
  assert.equal(calls.verify.length, 0);
});

test("téléphone, étape 2 : clé absente, compte refusé, aucun changement en cours, secret illisible", async () => {
  const cases = [
    [{ readKey: () => null }, "misconfigured"],
    [{ getPhoneChange: async () => ({ ok: false, reason: "not_authorized" }) }, "not_authorized"],
    [{ getPhoneChange: async () => ({ ok: false, reason: "not_enabled" }) }, "not_enabled"],
    [{ getPhoneChange: async () => ({ ok: true, pendingSecretEncrypted: null }) }, "no_phone_change"],
    [{ decrypt: () => null }, "unreadable"],
  ];
  for (const [overrides, reason] of cases) {
    const { deps, calls } = makeConfirmDeps(overrides);
    assert.deepEqual(await runAdminTotpPhoneChangeConfirm({ userId: "u1", code: "654321", nowMs: NOW, deps }), { ok: false, reason });
    assert.equal(calls.confirm.length, 0);
    assert.equal(calls.failures, 0);
  }
});

test("téléphone, étape 2 : code faux compté comme échec, rien n'est remplacé", async () => {
  const { deps, calls } = makeConfirmDeps();
  assert.deepEqual(await runAdminTotpPhoneChangeConfirm({ userId: "u1", code: "000000", nowMs: NOW, deps }), { ok: false, reason: "invalid_new_code" });
  assert.equal(calls.failures, 1);
  assert.equal(calls.confirm.length, 0);
  assert.equal(calls.resets, 0);
});

test("téléphone, étape 2 : hachage des codes de secours impossible, rien n'est remplacé", async () => {
  const { deps, calls } = makeConfirmDeps({ hashRecoveryCode: () => null });
  assert.deepEqual(await runAdminTotpPhoneChangeConfirm({ userId: "u1", code: "654321", nowMs: NOW, deps }), { ok: false, reason: "misconfigured" });
  assert.equal(calls.confirm.length, 0);
  assert.equal(calls.resets, 0);
});

test("téléphone, étape 2 : refus de la base au remplacement", async () => {
  for (const [dbReason, reason] of [["not_pending", "no_phone_change"], ["not_authorized", "not_authorized"]]) {
    const { deps, calls } = makeConfirmDeps({ confirmPhoneChange: async () => ({ ok: false, reason: dbReason }) });
    assert.deepEqual(await runAdminTotpPhoneChangeConfirm({ userId: "u1", code: "654321", nowMs: NOW, deps }), { ok: false, reason });
    assert.equal(calls.resets, 0);
  }
});

test("téléphone : messages en français", () => {
  assert.equal(getAdminTotpPhoneChangeMessage("invalid_new_code"), "Code incorrect. Saisissez le code affiché par le nouveau téléphone.");
  assert.equal(getAdminTotpPhoneChangeMessage("no_phone_change"), "Aucun changement de téléphone en cours. Recommencez.");
  assert.equal(getAdminTotpPhoneChangeMessage("not_enabled"), "Activez d’abord la double authentification.");
  assert.equal(getAdminTotpPhoneChangeMessage("replayed"), "Ce code a déjà servi. Attendez le code suivant.");
});
