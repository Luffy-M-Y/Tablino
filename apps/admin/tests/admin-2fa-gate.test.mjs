import assert from "node:assert/strict";
import test from "node:test";
import {
  getAdmin2faMessage,
  normalizeAdmin2faCode,
  runAdmin2faEnrollmentStart,
  runAdmin2faRecoveryCodesRegeneration,
  runAdmin2faVerification,
} from "../src/lib/admin-2fa-gate.mjs";

const KEY = "cle";
const NOW = 1_798_000_000_000;
const RECOVERY_CODES = ["AAAA-BBBB-CCCC-DDDD", "EEEE-FFFF-GGGG-HHHH"];
// Empreinte simulée : forme d'un code de secours (16 caractères base32, tirets et espaces ignorés).
function fakeHash(code) {
  const clean = code.replace(/[\s-]/g, "").toUpperCase();
  return /^[A-Z2-7]{16}$/.test(clean) ? "h:" + clean : null;
}
const RECOVERY_HASHES = RECOVERY_CODES.map(fakeHash);

function makeDeps(overrides = {}) {
  const calls = { failures: 0, resets: 0, confirm: [], record: [], verify: [], consume: [], replace: [] };
  const deps = {
    checkRateLimit: async () => ({ allowed: true }),
    recordFailure: async () => { calls.failures += 1; },
    resetAttempts: async () => { calls.resets += 1; },
    readKey: () => KEY,
    getLoginState: async () => ({ ok: true, status: "enabled", secretEncrypted: "v1:abc", lastUsedStep: 41 }),
    decrypt: (value, key) => (value === "v1:abc" && key === KEY ? "SECRET" : null),
    verifyCode: (input) => {
      calls.verify.push(input);
      return input.code === "123456" ? { ok: true, step: 42 } : { ok: false };
    },
    confirmEnrollment: async (input) => { calls.confirm.push(input); return { ok: true }; },
    recordLogin: async (input) => { calls.record.push(input); return { ok: true }; },
    generateRecoveryCodes: () => [...RECOVERY_CODES],
    hashRecoveryCode: fakeHash,
    consumeRecoveryCode: async (input) => { calls.consume.push(input); return { ok: true }; },
    replaceRecoveryCodes: async (input) => { calls.replace.push(input); return { ok: true }; },
    ...overrides,
  };
  return { deps, calls };
}

test("2FA connexion : code valide d'une 2FA active, pas enregistré, essais remis à zéro", async () => {
  const { deps, calls } = makeDeps();
  assert.deepEqual(await runAdmin2faVerification({ userId: "u1", code: " 123 456 ", nowMs: NOW, deps }), { ok: true, recoveryCodes: null });
  assert.deepEqual(calls.verify, [{ secret: "SECRET", code: "123456", nowMs: NOW, lastUsedStep: 41 }]);
  assert.deepEqual(calls.record, [{ userId: "u1", secretEncrypted: "v1:abc", step: 42 }]);
  assert.equal(calls.confirm.length, 0);
  assert.equal(calls.resets, 1);
  assert.equal(calls.failures, 0);
});

test("2FA connexion : premier code d'une activation en attente, sans anti-rejeu préalable", async () => {
  const { deps, calls } = makeDeps({
    getLoginState: async () => ({ ok: true, status: "pending", secretEncrypted: "v1:abc" }),
  });
  assert.deepEqual(await runAdmin2faVerification({ userId: "u1", code: "123456", nowMs: NOW, deps }), { ok: true, recoveryCodes: RECOVERY_CODES });
  assert.equal(calls.verify[0].lastUsedStep, null);
  assert.deepEqual(calls.confirm, [{ userId: "u1", secretEncrypted: "v1:abc", step: 42, recoveryCodeHashes: RECOVERY_HASHES }]);
  assert.equal(calls.record.length, 0);
});

test("2FA connexion : étape expirée ou format invalide, sans compter d'essai", async () => {
  for (const userId of [null, ""]) {
    const { deps, calls } = makeDeps();
    assert.deepEqual(await runAdmin2faVerification({ userId, code: "123456", nowMs: NOW, deps }), { ok: false, reason: "expired" });
    assert.equal(calls.verify.length, 0);
  }
  for (const code of ["12345", "1234567", "abcdef", null, 123456]) {
    const { deps, calls } = makeDeps();
    assert.deepEqual(await runAdmin2faVerification({ userId: "u1", code, nowMs: NOW, deps }), { ok: false, reason: "invalid_format" });
    assert.equal(calls.failures, 0);
  }
});

test("2FA connexion : limite d'essais atteinte, aucun code vérifié", async () => {
  const { deps, calls } = makeDeps({ checkRateLimit: async () => ({ allowed: false }) });
  assert.deepEqual(await runAdmin2faVerification({ userId: "u1", code: "123456", nowMs: NOW, deps }), { ok: false, reason: "rate_limited" });
  assert.equal(calls.verify.length, 0);
});

test("2FA connexion : clé absente, compte refusé, aucune 2FA ou secret illisible", async () => {
  const cases = [
    [{ readKey: () => null }, "misconfigured"],
    [{ getLoginState: async () => ({ ok: false, reason: "not_authorized" }) }, "not_authorized"],
    [{ getLoginState: async () => ({ ok: true, status: "none" }) }, "not_enrolled"],
    [{ decrypt: () => null }, "unreadable"],
  ];
  for (const [overrides, reason] of cases) {
    const { deps, calls } = makeDeps(overrides);
    assert.deepEqual(await runAdmin2faVerification({ userId: "u1", code: "123456", nowMs: NOW, deps }), { ok: false, reason });
    assert.equal(calls.verify.length, 0);
    assert.equal(calls.resets, 0);
  }
});

test("2FA connexion : code faux compté comme échec, rien n'est enregistré", async () => {
  const { deps, calls } = makeDeps();
  assert.deepEqual(await runAdmin2faVerification({ userId: "u1", code: "000000", nowMs: NOW, deps }), { ok: false, reason: "invalid_code" });
  assert.equal(calls.failures, 1);
  assert.equal(calls.record.length, 0);
  assert.equal(calls.resets, 0);
});

test("2FA connexion : code rejoué refusé par la base et compté comme échec", async () => {
  const { deps, calls } = makeDeps({ recordLogin: async () => ({ ok: false, reason: "replayed" }) });
  assert.deepEqual(await runAdmin2faVerification({ userId: "u1", code: "123456", nowMs: NOW, deps }), { ok: false, reason: "replayed" });
  assert.equal(calls.failures, 1);
  assert.equal(calls.resets, 0);
});

test("2FA connexion : refus de la base à l'activation ou à la connexion", async () => {
  const pending = async () => ({ ok: true, status: "pending", secretEncrypted: "v1:abc" });
  const cases = [
    [{ getLoginState: pending, confirmEnrollment: async () => ({ ok: false, reason: "not_pending" }) }, "not_enrolled"],
    [{ getLoginState: pending, confirmEnrollment: async () => ({ ok: false, reason: "not_authorized" }) }, "not_authorized"],
    [{ recordLogin: async () => ({ ok: false, reason: "not_authorized" }) }, "not_authorized"],
  ];
  for (const [overrides, reason] of cases) {
    const { deps, calls } = makeDeps(overrides);
    assert.deepEqual(await runAdmin2faVerification({ userId: "u1", code: "123456", nowMs: NOW, deps }), { ok: false, reason });
    assert.equal(calls.resets, 0);
  }
});

test("2FA activation avant session : secret chiffré enregistré", async () => {
  const started = [];
  const deps = {
    readKey: () => KEY,
    generateSecret: () => "SECRET",
    encrypt: (secret, key) => `enc(${secret},${key})`,
    startEnrollment: async (input) => { started.push(input); return { ok: true }; },
  };
  assert.deepEqual(await runAdmin2faEnrollmentStart({ userId: "u1", deps }), { ok: true });
  assert.deepEqual(started, [{ userId: "u1", secretEncrypted: "enc(SECRET,cle)" }]);
});

test("2FA activation avant session : étape expirée, clé absente, déjà active ou refus", async () => {
  const base = {
    readKey: () => KEY,
    generateSecret: () => "SECRET",
    encrypt: () => "enc",
    startEnrollment: async () => ({ ok: true }),
  };
  assert.deepEqual(await runAdmin2faEnrollmentStart({ userId: null, deps: base }), { ok: false, reason: "expired" });
  assert.deepEqual(await runAdmin2faEnrollmentStart({ userId: "u1", deps: { ...base, readKey: () => null } }), { ok: false, reason: "misconfigured" });
  assert.deepEqual(
    await runAdmin2faEnrollmentStart({ userId: "u1", deps: { ...base, startEnrollment: async () => ({ ok: false, reason: "already_enabled" }) } }),
    { ok: false, reason: "already_enabled" },
  );
  assert.deepEqual(
    await runAdmin2faEnrollmentStart({ userId: "u1", deps: { ...base, startEnrollment: async () => ({ ok: false, reason: "not_authorized" }) } }),
    { ok: false, reason: "not_authorized" },
  );
});

test("2FA : code normalisé et messages en français", () => {
  assert.equal(normalizeAdmin2faCode("12 34 56"), "123456");
  assert.equal(normalizeAdmin2faCode("12a456"), null);
  assert.equal(getAdmin2faMessage("invalid_code"), "Code incorrect. Vérifiez l’heure du téléphone et réessayez.");
  assert.equal(getAdmin2faMessage("inconnu"), "Accès refusé.");
});

// ─── Codes de secours ─────────────────────────────────────────────────────────

test("2FA code de secours : accepté une fois, sans code TOTP ni clé, essais remis à zéro", async () => {
  const { deps, calls } = makeDeps({ readKey: () => null });
  assert.deepEqual(
    await runAdmin2faVerification({ userId: "u1", code: " abcd-efgh-ijkl-mnop ", nowMs: NOW, deps }),
    { ok: true, recoveryCodes: null },
  );
  assert.deepEqual(calls.consume, [{ userId: "u1", codeHash: "h:ABCDEFGHIJKLMNOP" }]);
  assert.equal(calls.verify.length, 0);
  assert.equal(calls.record.length, 0);
  assert.equal(calls.resets, 1);
  assert.equal(calls.failures, 0);
});

test("2FA code de secours : inconnu, déjà utilisé ou 2FA non active, compté comme échec", async () => {
  for (const reason of ["invalid_code", "not_enabled"]) {
    const { deps, calls } = makeDeps({ consumeRecoveryCode: async () => ({ ok: false, reason }) });
    assert.deepEqual(
      await runAdmin2faVerification({ userId: "u1", code: "ABCD-EFGH-IJKL-MNOP", nowMs: NOW, deps }),
      { ok: false, reason: "invalid_code" },
    );
    assert.equal(calls.failures, 1);
    assert.equal(calls.resets, 0);
  }
  const { deps, calls } = makeDeps({ consumeRecoveryCode: async () => ({ ok: false, reason: "not_authorized" }) });
  assert.deepEqual(
    await runAdmin2faVerification({ userId: "u1", code: "ABCD-EFGH-IJKL-MNOP", nowMs: NOW, deps }),
    { ok: false, reason: "not_authorized" },
  );
  assert.equal(calls.failures, 0);
  assert.equal(calls.resets, 0);
});

test("2FA code de secours : limite d'essais atteinte, aucun code consommé", async () => {
  const { deps, calls } = makeDeps({ checkRateLimit: async () => ({ allowed: false }) });
  assert.deepEqual(
    await runAdmin2faVerification({ userId: "u1", code: "ABCD-EFGH-IJKL-MNOP", nowMs: NOW, deps }),
    { ok: false, reason: "rate_limited" },
  );
  assert.equal(calls.consume.length, 0);
});

test("2FA connexion : forme invalide (ni 6 chiffres ni code de secours), aucun code consommé", async () => {
  for (const code of ["ABCD-EFGH-IJKL-MNO", "ABCD-EFGH-IJKL-MNO1", "12345a"]) {
    const { deps, calls } = makeDeps();
    assert.deepEqual(await runAdmin2faVerification({ userId: "u1", code, nowMs: NOW, deps }), { ok: false, reason: "invalid_format" });
    assert.equal(calls.consume.length, 0);
    assert.equal(calls.failures, 0);
  }
});

test("2FA activation : empreinte de code de secours manquante, activation non confirmée", async () => {
  const { deps, calls } = makeDeps({
    getLoginState: async () => ({ ok: true, status: "pending", secretEncrypted: "v1:abc" }),
    generateRecoveryCodes: () => ["AAAA-BBBB-CCCC-DDDD", "invalide"],
  });
  assert.deepEqual(await runAdmin2faVerification({ userId: "u1", code: "123456", nowMs: NOW, deps }), { ok: false, reason: "misconfigured" });
  assert.equal(calls.confirm.length, 0);
  assert.equal(calls.resets, 0);
});

test("2FA vérification sur /securite : une activation en attente est refusée avant tout code", async () => {
  const { deps, calls } = makeDeps({
    getLoginState: async () => ({ ok: true, status: "pending", secretEncrypted: "v1:abc" }),
  });
  assert.deepEqual(
    await runAdmin2faVerification({ userId: "u1", code: "123456", nowMs: NOW, deps, allowEnrollment: false }),
    { ok: false, reason: "not_enrolled" },
  );
  assert.equal(calls.verify.length, 0);
  assert.equal(calls.confirm.length, 0);
});

test("2FA nouveaux codes de secours : code TOTP valide (anti-rejeu), anciens codes remplacés", async () => {
  const { deps, calls } = makeDeps();
  assert.deepEqual(
    await runAdmin2faRecoveryCodesRegeneration({ userId: "u1", code: "123456", nowMs: NOW, deps }),
    { ok: true, recoveryCodes: RECOVERY_CODES },
  );
  assert.deepEqual(calls.record, [{ userId: "u1", secretEncrypted: "v1:abc", step: 42 }]);
  assert.deepEqual(calls.replace, [{ userId: "u1", codeHashes: RECOVERY_HASHES }]);
});

test("2FA nouveaux codes de secours : un code de secours valide suffit", async () => {
  const { deps, calls } = makeDeps();
  assert.deepEqual(
    await runAdmin2faRecoveryCodesRegeneration({ userId: "u1", code: "ABCD-EFGH-IJKL-MNOP", nowMs: NOW, deps }),
    { ok: true, recoveryCodes: RECOVERY_CODES },
  );
  assert.equal(calls.consume.length, 1);
  assert.equal(calls.replace.length, 1);
});

test("2FA nouveaux codes de secours : refusés sans code valide, sur une activation en attente ou au rejeu", async () => {
  const cases = [
    [{}, "000000", "invalid_code"],
    [{}, "12345", "invalid_format"],
    [{ getLoginState: async () => ({ ok: true, status: "pending", secretEncrypted: "v1:abc" }) }, "123456", "not_enrolled"],
    [{ recordLogin: async () => ({ ok: false, reason: "replayed" }) }, "123456", "replayed"],
    [{ checkRateLimit: async () => ({ allowed: false }) }, "123456", "rate_limited"],
  ];
  for (const [overrides, code, reason] of cases) {
    const { deps, calls } = makeDeps(overrides);
    assert.deepEqual(await runAdmin2faRecoveryCodesRegeneration({ userId: "u1", code, nowMs: NOW, deps }), { ok: false, reason });
    assert.equal(calls.replace.length, 0);
    assert.equal(calls.confirm.length, 0);
  }
});

test("2FA nouveaux codes de secours : refus de la base au remplacement", async () => {
  const cases = [["not_enabled", "not_enrolled"], ["not_authorized", "not_authorized"], ["invalid_input", "not_authorized"]];
  for (const [dbReason, reason] of cases) {
    const { deps } = makeDeps({ replaceRecoveryCodes: async () => ({ ok: false, reason: dbReason }) });
    assert.deepEqual(await runAdmin2faRecoveryCodesRegeneration({ userId: "u1", code: "123456", nowMs: NOW, deps }), { ok: false, reason });
  }
});

test("2FA : message de format avec code de secours", () => {
  assert.equal(getAdmin2faMessage("invalid_format"), "Saisissez le code à 6 chiffres de l’application d’authentification ou un code de secours.");
});
