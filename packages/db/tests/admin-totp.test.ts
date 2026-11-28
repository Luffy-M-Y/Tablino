import assert from "node:assert/strict";
import test from "node:test";
import {
  cancelAdminTotpPhoneChange,
  confirmAdminTotpEnrollment,
  confirmAdminTotpPhoneChange,
  consumeAdminTotpRecoveryCode,
  countUnusedAdminTotpRecoveryCodes,
  getAdminTotpLoginState,
  getAdminTotpPhoneChange,
  getAdminTotpState,
  recordAdminTotpLogin,
  replaceAdminTotpRecoveryCodes,
  startAdminTotpEnrollment,
  startAdminTotpPhoneChange,
} from "../src/admin-totp";
import * as schema from "../src/schema";

// Harnais : les lignes simulées sont rendues dans l'ordre des requêtes ; le where n'est pas exécuté.
type SelectQuery = {
  from: (table: unknown) => SelectQuery;
  where: (condition: unknown) => SelectQuery;
  for: (lock: "update") => SelectQuery;
  limit: (count: number) => Promise<unknown[]>;
};

type WriteRecord = {
  kind: "insert" | "update" | "delete";
  table: unknown;
  values?: unknown;
  conflict?: Record<string, unknown>;
  condition?: unknown;
};

function createMemoryDatabase({
  selectedRows = [],
  writeResults = [],
}: {
  selectedRows?: unknown[][];
  writeResults?: unknown[][];
} = {}) {
  const selects: Array<{ table?: unknown; lock?: "update" }> = [];
  const writes: WriteRecord[] = [];
  let transactionCount = 0;

  const select = (): SelectQuery => {
    const record: { table?: unknown; lock?: "update" } = {};
    selects.push(record);
    const query: SelectQuery = {
      from: (table) => {
        record.table = table;
        return query;
      },
      where: () => query,
      for: (lock) => {
        record.lock = lock;
        return query;
      },
      limit: async () => selectedRows.shift() ?? [],
    };
    return query;
  };

  const tx = {
    select,
    insert: (table: unknown) => {
      const record: WriteRecord = { kind: "insert", table };
      writes.push(record);
      const chain = {
        values: (values: unknown) => {
          record.values = values;
          return chain;
        },
        onConflictDoUpdate: (conflict: Record<string, unknown>) => {
          record.conflict = conflict;
          return chain;
        },
        returning: async () => writeResults.shift() ?? [],
      };
      return chain;
    },
    update: (table: unknown) => {
      const record: WriteRecord = { kind: "update", table };
      writes.push(record);
      const chain = {
        set: (values: Record<string, unknown>) => {
          record.values = values;
          return chain;
        },
        where: (condition: unknown) => {
          record.condition = condition;
          return chain;
        },
        returning: async () => writeResults.shift() ?? [],
      };
      return chain;
    },
    delete: (table: unknown) => {
      const record: WriteRecord = { kind: "delete", table };
      writes.push(record);
      const chain = {
        where: (condition: unknown) => {
          record.condition = condition;
          return chain;
        },
      };
      return chain;
    },
  };

  return {
    database: {
      select,
      transaction: async (callback: (transaction: typeof tx) => Promise<unknown>) => {
        transactionCount++;
        return callback(tx);
      },
    } as never,
    selects,
    writes,
    get transactionCount() {
      return transactionCount;
    },
  };
}

const NOW = new Date("2026-11-28T10:00:00.000Z");
const activeAdmin = { role: "university_admin", revokedAt: null, email: "admin@example.test" };

// ─── getAdminTotpState ────────────────────────────────────────────────────────

test("getAdminTotpState refuse une entrée invalide sans requête", async () => {
  const fake = createMemoryDatabase();
  for (const input of [{ userId: "  " }, { userId: 42 as never }, null as never]) {
    assert.deepEqual(await getAdminTotpState(input, fake.database), { ok: false, reason: "invalid_input" });
  }
  assert.equal(fake.selects.length, 0);
});

test("getAdminTotpState refuse un utilisateur absent, révoqué ou étudiant", async () => {
  const cases = [
    [],
    [{ ...activeAdmin, revokedAt: new Date("2026-11-01T00:00:00.000Z") }],
    [{ ...activeAdmin, role: "student" }],
  ];
  for (const userRows of cases) {
    const fake = createMemoryDatabase({ selectedRows: [userRows] });
    assert.deepEqual(
      await getAdminTotpState({ userId: "user-1" }, fake.database),
      { ok: false, reason: "not_authorized" },
    );
    assert.equal(fake.selects.length, 1);
  }
});

test("getAdminTotpState renvoie none, pending ou enabled", async () => {
  const none = createMemoryDatabase({ selectedRows: [[activeAdmin], []] });
  assert.deepEqual(
    await getAdminTotpState({ userId: "user-1" }, none.database),
    { ok: true, status: "none", email: "admin@example.test" },
  );
  assert.equal(none.selects[1].table, schema.adminTotp);

  const pending = createMemoryDatabase({
    selectedRows: [[{ ...activeAdmin, role: "super_admin_lector" }], [{ secretEncrypted: "v1:abc", enabledAt: null }]],
  });
  assert.deepEqual(
    await getAdminTotpState({ userId: "user-1" }, pending.database),
    { ok: true, status: "pending", email: "admin@example.test", secretEncrypted: "v1:abc" },
  );

  const enabled = createMemoryDatabase({
    selectedRows: [[{ ...activeAdmin, role: "super_admin" }], [{ secretEncrypted: "v1:abc", enabledAt: NOW }]],
  });
  const enabledState = await getAdminTotpState({ userId: "user-1" }, enabled.database);
  assert.deepEqual(enabledState, { ok: true, status: "enabled", email: "admin@example.test" });
  assert.equal("secretEncrypted" in enabledState, false);
});

// ─── startAdminTotpEnrollment ─────────────────────────────────────────────────

test("startAdminTotpEnrollment refuse une entrée invalide sans transaction", async () => {
  const fake = createMemoryDatabase();
  const inputs = [
    { userId: " ", secretEncrypted: "v1:abc" },
    { userId: "user-1", secretEncrypted: "" },
    { userId: "user-1", secretEncrypted: 7 as never },
    null as never,
  ];
  for (const input of inputs) {
    assert.deepEqual(await startAdminTotpEnrollment(input, fake.database, NOW), { ok: false, reason: "invalid_input" });
  }
  assert.equal(fake.transactionCount, 0);
});

test("startAdminTotpEnrollment refuse un admin révoqué ou un étudiant sans écrire", async () => {
  const cases = [
    [],
    [{ role: "super_admin_editor", revokedAt: new Date("2026-11-01T00:00:00.000Z") }],
    [{ role: "student", revokedAt: null }],
  ];
  for (const userRows of cases) {
    const fake = createMemoryDatabase({ selectedRows: [userRows] });
    assert.deepEqual(
      await startAdminTotpEnrollment({ userId: "user-1", secretEncrypted: "v1:abc" }, fake.database, NOW),
      { ok: false, reason: "not_authorized" },
    );
    assert.equal(fake.writes.length, 0);
  }
});

test("startAdminTotpEnrollment enregistre le secret en attente, sans écraser une 2FA active", async () => {
  const fake = createMemoryDatabase({
    selectedRows: [[{ role: "university_admin", revokedAt: null }]],
    writeResults: [[{ userId: "user-1" }]],
  });
  const result = await startAdminTotpEnrollment({ userId: " user-1 ", secretEncrypted: "v1:abc" }, fake.database, NOW);
  assert.deepEqual(result, { ok: true });
  assert.equal(fake.selects[0].table, schema.users);
  assert.equal(fake.selects[0].lock, "update");
  assert.equal(fake.writes.length, 1);
  const write = fake.writes[0];
  assert.equal(write.kind, "insert");
  assert.equal(write.table, schema.adminTotp);
  assert.deepEqual(write.values, {
    userId: "user-1",
    secretEncrypted: "v1:abc",
    enabledAt: null,
    lastUsedStep: null,
    createdAt: NOW,
    updatedAt: NOW,
  });
  assert.equal(write.conflict?.target, schema.adminTotp.userId);
  assert.deepEqual(write.conflict?.set, { secretEncrypted: "v1:abc", lastUsedStep: null, updatedAt: NOW });
  assert.ok(write.conflict?.setWhere, "setWhere (enabled_at IS NULL) obligatoire");
});

test("startAdminTotpEnrollment renvoie already_enabled si aucune ligne n'est écrite", async () => {
  const fake = createMemoryDatabase({
    selectedRows: [[{ role: "super_admin", revokedAt: null }]],
    writeResults: [[]],
  });
  assert.deepEqual(
    await startAdminTotpEnrollment({ userId: "user-1", secretEncrypted: "v1:abc" }, fake.database, NOW),
    { ok: false, reason: "already_enabled" },
  );
});

// ─── confirmAdminTotpEnrollment ───────────────────────────────────────────────

test("confirmAdminTotpEnrollment refuse une entrée invalide sans transaction", async () => {
  const fake = createMemoryDatabase();
  const inputs = [
    { userId: "", secretEncrypted: "v1:abc", step: 1 },
    { userId: "user-1", secretEncrypted: " ", step: 1 },
    { userId: "user-1", secretEncrypted: "v1:abc", step: -1 },
    { userId: "user-1", secretEncrypted: "v1:abc", step: 1.5 },
    { userId: "user-1", secretEncrypted: "v1:abc", step: "1" as never },
    null as never,
  ];
  for (const input of inputs) {
    assert.deepEqual(await confirmAdminTotpEnrollment(input, fake.database, NOW), { ok: false, reason: "invalid_input" });
  }
  assert.equal(fake.transactionCount, 0);
});

test("confirmAdminTotpEnrollment refuse un admin révoqué ou un étudiant sans écrire", async () => {
  const cases = [
    [],
    [{ role: "university_admin", revokedAt: new Date("2026-11-01T00:00:00.000Z") }],
    [{ role: "student", revokedAt: null }],
  ];
  for (const userRows of cases) {
    const fake = createMemoryDatabase({ selectedRows: [userRows] });
    assert.deepEqual(
      await confirmAdminTotpEnrollment({ userId: "user-1", secretEncrypted: "v1:abc", step: 10 }, fake.database, NOW),
      { ok: false, reason: "not_authorized" },
    );
    assert.equal(fake.writes.length, 0);
  }
});

test("confirmAdminTotpEnrollment active la 2FA et mémorise le pas utilisé", async () => {
  const fake = createMemoryDatabase({
    selectedRows: [[{ role: "super_admin_lector", revokedAt: null }]],
    writeResults: [[{ userId: "user-1" }]],
  });
  assert.deepEqual(
    await confirmAdminTotpEnrollment({ userId: "user-1", secretEncrypted: "v1:abc", step: 59_000_000 }, fake.database, NOW),
    { ok: true },
  );
  assert.equal(fake.selects[0].lock, "update");
  assert.equal(fake.writes.length, 1);
  assert.equal(fake.writes[0].kind, "update");
  assert.equal(fake.writes[0].table, schema.adminTotp);
  assert.deepEqual(fake.writes[0].values, { enabledAt: NOW, lastUsedStep: 59_000_000, updatedAt: NOW });
  assert.ok(fake.writes[0].condition, "condition (utilisateur, secret, enabled_at IS NULL) obligatoire");
});

test("confirmAdminTotpEnrollment renvoie not_pending si le secret a changé ou est déjà actif", async () => {
  const fake = createMemoryDatabase({
    selectedRows: [[{ role: "university_admin", revokedAt: null }]],
    writeResults: [[]],
  });
  assert.deepEqual(
    await confirmAdminTotpEnrollment({ userId: "user-1", secretEncrypted: "v1:abc", step: 10 }, fake.database, NOW),
    { ok: false, reason: "not_pending" },
  );
});

// ─── getAdminTotpLoginState ───────────────────────────────────────────────────

test("getAdminTotpLoginState refuse une entrée invalide sans requête", async () => {
  const fake = createMemoryDatabase();
  for (const input of [{ userId: "" }, { userId: 3 as never }, null as never]) {
    assert.deepEqual(await getAdminTotpLoginState(input, fake.database), { ok: false, reason: "invalid_input" });
  }
  assert.equal(fake.selects.length, 0);
});

test("getAdminTotpLoginState refuse un utilisateur absent, révoqué ou étudiant", async () => {
  const cases = [
    [],
    [{ role: "super_admin", revokedAt: new Date("2026-11-01T00:00:00.000Z") }],
    [{ role: "student", revokedAt: null }],
  ];
  for (const userRows of cases) {
    const fake = createMemoryDatabase({ selectedRows: [userRows] });
    assert.deepEqual(
      await getAdminTotpLoginState({ userId: "user-1" }, fake.database),
      { ok: false, reason: "not_authorized" },
    );
    assert.equal(fake.selects.length, 1);
  }
});

test("getAdminTotpLoginState renvoie none, pending ou enabled avec le dernier pas", async () => {
  const admin = { role: "super_admin_editor", revokedAt: null };
  const none = createMemoryDatabase({ selectedRows: [[admin], []] });
  assert.deepEqual(await getAdminTotpLoginState({ userId: "user-1" }, none.database), { ok: true, status: "none" });

  const pending = createMemoryDatabase({
    selectedRows: [[admin], [{ secretEncrypted: "v1:abc", enabledAt: null, lastUsedStep: null }]],
  });
  assert.deepEqual(
    await getAdminTotpLoginState({ userId: "user-1" }, pending.database),
    { ok: true, status: "pending", secretEncrypted: "v1:abc" },
  );

  const enabled = createMemoryDatabase({
    selectedRows: [[admin], [{ secretEncrypted: "v1:abc", enabledAt: NOW, lastUsedStep: 42 }]],
  });
  assert.deepEqual(
    await getAdminTotpLoginState({ userId: "user-1" }, enabled.database),
    { ok: true, status: "enabled", secretEncrypted: "v1:abc", lastUsedStep: 42 },
  );
  assert.equal(enabled.selects[1].table, schema.adminTotp);
});

// ─── recordAdminTotpLogin ─────────────────────────────────────────────────────

test("recordAdminTotpLogin refuse une entrée invalide sans transaction", async () => {
  const fake = createMemoryDatabase();
  const inputs = [
    { userId: " ", secretEncrypted: "v1:abc", step: 1 },
    { userId: "user-1", secretEncrypted: "", step: 1 },
    { userId: "user-1", secretEncrypted: "v1:abc", step: -1 },
    { userId: "user-1", secretEncrypted: "v1:abc", step: Number.NaN },
    null as never,
  ];
  for (const input of inputs) {
    assert.deepEqual(await recordAdminTotpLogin(input, fake.database, NOW), { ok: false, reason: "invalid_input" });
  }
  assert.equal(fake.transactionCount, 0);
});

test("recordAdminTotpLogin refuse un admin révoqué ou un étudiant sans écrire", async () => {
  const cases = [
    [],
    [{ role: "university_admin", revokedAt: new Date("2026-11-01T00:00:00.000Z") }],
    [{ role: "student", revokedAt: null }],
  ];
  for (const userRows of cases) {
    const fake = createMemoryDatabase({ selectedRows: [userRows] });
    assert.deepEqual(
      await recordAdminTotpLogin({ userId: "user-1", secretEncrypted: "v1:abc", step: 10 }, fake.database, NOW),
      { ok: false, reason: "not_authorized" },
    );
    assert.equal(fake.writes.length, 0);
  }
});

test("recordAdminTotpLogin enregistre le pas accepté par un UPDATE conditionnel", async () => {
  const fake = createMemoryDatabase({
    selectedRows: [[{ role: "university_admin", revokedAt: null }]],
    writeResults: [[{ userId: "user-1" }]],
  });
  assert.deepEqual(
    await recordAdminTotpLogin({ userId: "user-1", secretEncrypted: "v1:abc", step: 59_000_001 }, fake.database, NOW),
    { ok: true },
  );
  assert.equal(fake.selects[0].lock, "update");
  assert.equal(fake.writes.length, 1);
  assert.equal(fake.writes[0].kind, "update");
  assert.equal(fake.writes[0].table, schema.adminTotp);
  assert.deepEqual(fake.writes[0].values, { lastUsedStep: 59_000_001, updatedAt: NOW });
  assert.ok(fake.writes[0].condition, "condition (secret, enabled_at, last_used_step < pas) obligatoire");
});

test("recordAdminTotpLogin renvoie replayed si aucune ligne n'est mise à jour", async () => {
  const fake = createMemoryDatabase({
    selectedRows: [[{ role: "super_admin", revokedAt: null }]],
    writeResults: [[]],
  });
  assert.deepEqual(
    await recordAdminTotpLogin({ userId: "user-1", secretEncrypted: "v1:abc", step: 10 }, fake.database, NOW),
    { ok: false, reason: "replayed" },
  );
});

// ─── Codes de secours ─────────────────────────────────────────────────────────

const HASHES = Array.from({ length: 10 }, (_, index) => index.toString(16).repeat(64));
const enabledTotp = { enabledAt: new Date("2026-11-20T00:00:00.000Z") };
const refusedUsers = [
  [],
  [{ role: "university_admin", revokedAt: new Date("2026-11-01T00:00:00.000Z") }],
  [{ role: "student", revokedAt: null }],
];

test("confirmAdminTotpEnrollment refuse des empreintes de codes de secours invalides sans transaction", async () => {
  const fake = createMemoryDatabase();
  const invalid = [
    [],
    HASHES.slice(0, 9),
    [...HASHES, "a".repeat(64)],
    [...HASHES.slice(0, 9), HASHES[0]],
    [...HASHES.slice(0, 9), "A".repeat(64)],
    [...HASHES.slice(0, 9), "0".repeat(63)],
    "x" as never,
  ];
  for (const recoveryCodeHashes of invalid) {
    assert.deepEqual(
      await confirmAdminTotpEnrollment(
        { userId: "user-1", secretEncrypted: "v1:abc", step: 10, recoveryCodeHashes },
        fake.database,
        NOW,
      ),
      { ok: false, reason: "invalid_input" },
    );
  }
  assert.equal(fake.transactionCount, 0);
});

test("confirmAdminTotpEnrollment écrit les 10 codes de secours dans la même transaction", async () => {
  const fake = createMemoryDatabase({
    selectedRows: [[{ role: "university_admin", revokedAt: null }]],
    writeResults: [[{ userId: "user-1" }]],
  });
  assert.deepEqual(
    await confirmAdminTotpEnrollment(
      { userId: "user-1", secretEncrypted: "v1:abc", step: 10, recoveryCodeHashes: HASHES },
      fake.database,
      NOW,
    ),
    { ok: true },
  );
  assert.equal(fake.transactionCount, 1);
  assert.deepEqual(fake.writes.map((write) => [write.kind, write.table]), [
    ["update", schema.adminTotp],
    ["delete", schema.adminTotpRecoveryCodes],
    ["insert", schema.adminTotpRecoveryCodes],
  ]);
  assert.ok(fake.writes[1].condition, "suppression limitée à l'utilisateur");
  assert.deepEqual(
    fake.writes[2].values,
    HASHES.map((codeHash) => ({ userId: "user-1", codeHash, usedAt: null, createdAt: NOW })),
  );
});

test("confirmAdminTotpEnrollment n'écrit aucun code si l'activation n'est plus en attente", async () => {
  const fake = createMemoryDatabase({
    selectedRows: [[{ role: "university_admin", revokedAt: null }]],
    writeResults: [[]],
  });
  assert.deepEqual(
    await confirmAdminTotpEnrollment(
      { userId: "user-1", secretEncrypted: "v1:abc", step: 10, recoveryCodeHashes: HASHES },
      fake.database,
      NOW,
    ),
    { ok: false, reason: "not_pending" },
  );
  assert.deepEqual(fake.writes.map((write) => write.kind), ["update"]);
});

test("replaceAdminTotpRecoveryCodes refuse une entrée invalide sans transaction", async () => {
  const fake = createMemoryDatabase();
  for (const input of [
    { userId: " ", codeHashes: HASHES },
    { userId: "user-1", codeHashes: HASHES.slice(1) },
    { userId: "user-1", codeHashes: undefined as never },
    null as never,
  ]) {
    assert.deepEqual(await replaceAdminTotpRecoveryCodes(input, fake.database, NOW), { ok: false, reason: "invalid_input" });
  }
  assert.equal(fake.transactionCount, 0);
});

test("replaceAdminTotpRecoveryCodes refuse un admin révoqué ou un étudiant sans écrire", async () => {
  for (const userRows of refusedUsers) {
    const fake = createMemoryDatabase({ selectedRows: [userRows] });
    assert.deepEqual(
      await replaceAdminTotpRecoveryCodes({ userId: "user-1", codeHashes: HASHES }, fake.database, NOW),
      { ok: false, reason: "not_authorized" },
    );
    assert.equal(fake.selects.length, 1);
    assert.equal(fake.writes.length, 0);
  }
});

test("replaceAdminTotpRecoveryCodes refuse une 2FA absente ou en attente sans écrire", async () => {
  for (const totpRows of [[], [{ enabledAt: null }]]) {
    const fake = createMemoryDatabase({ selectedRows: [[{ role: "super_admin", revokedAt: null }], totpRows] });
    assert.deepEqual(
      await replaceAdminTotpRecoveryCodes({ userId: "user-1", codeHashes: HASHES }, fake.database, NOW),
      { ok: false, reason: "not_enabled" },
    );
    assert.equal(fake.writes.length, 0);
  }
});

test("replaceAdminTotpRecoveryCodes supprime les anciens codes puis écrit les 10 nouveaux", async () => {
  const fake = createMemoryDatabase({ selectedRows: [[{ role: "super_admin_editor", revokedAt: null }], [enabledTotp]] });
  assert.deepEqual(
    await replaceAdminTotpRecoveryCodes({ userId: "user-1", codeHashes: HASHES }, fake.database, NOW),
    { ok: true },
  );
  assert.equal(fake.selects[0].lock, "update");
  assert.equal(fake.selects[1].table, schema.adminTotp);
  assert.equal(fake.selects[1].lock, "update");
  assert.deepEqual(fake.writes.map((write) => [write.kind, write.table]), [
    ["delete", schema.adminTotpRecoveryCodes],
    ["insert", schema.adminTotpRecoveryCodes],
  ]);
  assert.ok(fake.writes[0].condition, "suppression limitée à l'utilisateur");
  assert.equal((fake.writes[1].values as unknown[]).length, 10);
});

test("consumeAdminTotpRecoveryCode refuse une entrée invalide sans transaction", async () => {
  const fake = createMemoryDatabase();
  for (const input of [
    { userId: "", codeHash: HASHES[0] },
    { userId: "user-1", codeHash: "ABCD-EFGH-IJKL-MNOP" },
    { userId: "user-1", codeHash: "f".repeat(65) },
    null as never,
  ]) {
    assert.deepEqual(await consumeAdminTotpRecoveryCode(input, fake.database, NOW), { ok: false, reason: "invalid_input" });
  }
  assert.equal(fake.transactionCount, 0);
});

test("consumeAdminTotpRecoveryCode refuse un admin révoqué ou un étudiant sans écrire", async () => {
  for (const userRows of refusedUsers) {
    const fake = createMemoryDatabase({ selectedRows: [userRows] });
    assert.deepEqual(
      await consumeAdminTotpRecoveryCode({ userId: "user-1", codeHash: HASHES[0] }, fake.database, NOW),
      { ok: false, reason: "not_authorized" },
    );
    assert.equal(fake.writes.length, 0);
  }
});

test("consumeAdminTotpRecoveryCode refuse une 2FA absente ou en attente sans écrire", async () => {
  for (const totpRows of [[], [{ enabledAt: null }]]) {
    const fake = createMemoryDatabase({ selectedRows: [[{ role: "university_admin", revokedAt: null }], totpRows] });
    assert.deepEqual(
      await consumeAdminTotpRecoveryCode({ userId: "user-1", codeHash: HASHES[0] }, fake.database, NOW),
      { ok: false, reason: "not_enabled" },
    );
    assert.equal(fake.writes.length, 0);
  }
});

test("consumeAdminTotpRecoveryCode marque le code utilisé par un UPDATE conditionnel", async () => {
  const fake = createMemoryDatabase({
    selectedRows: [[{ role: "university_admin", revokedAt: null }], [enabledTotp]],
    writeResults: [[{ id: "code-1" }]],
  });
  assert.deepEqual(
    await consumeAdminTotpRecoveryCode({ userId: "user-1", codeHash: HASHES[3] }, fake.database, NOW),
    { ok: true },
  );
  assert.equal(fake.selects[0].lock, "update");
  assert.equal(fake.writes.length, 1);
  assert.equal(fake.writes[0].kind, "update");
  assert.equal(fake.writes[0].table, schema.adminTotpRecoveryCodes);
  assert.deepEqual(fake.writes[0].values, { usedAt: NOW });
  assert.ok(fake.writes[0].condition, "condition (utilisateur, empreinte, used_at IS NULL) obligatoire");
});

test("consumeAdminTotpRecoveryCode renvoie invalid_code pour un code inconnu ou déjà utilisé", async () => {
  const fake = createMemoryDatabase({
    selectedRows: [[{ role: "university_admin", revokedAt: null }], [enabledTotp]],
    writeResults: [[]],
  });
  assert.deepEqual(
    await consumeAdminTotpRecoveryCode({ userId: "user-1", codeHash: HASHES[3] }, fake.database, NOW),
    { ok: false, reason: "invalid_code" },
  );
});

test("countUnusedAdminTotpRecoveryCodes compte les codes restants, 0 sans identifiant", async () => {
  const fake = createMemoryDatabase({ selectedRows: [[{ id: "a" }, { id: "b" }, { id: "c" }]] });
  assert.equal(await countUnusedAdminTotpRecoveryCodes({ userId: "user-1" }, fake.database), 3);
  assert.equal(fake.selects[0].table, schema.adminTotpRecoveryCodes);
  const empty = createMemoryDatabase();
  assert.equal(await countUnusedAdminTotpRecoveryCodes({ userId: " " }, empty.database), 0);
  assert.equal(empty.selects.length, 0);
});

// ─── Changement de téléphone ──────────────────────────────────────────────────

test("getAdminTotpPhoneChange : entrée invalide, compte refusé, 2FA absente ou en attente", async () => {
  const empty = createMemoryDatabase();
  assert.deepEqual(await getAdminTotpPhoneChange({ userId: " " }, empty.database), { ok: false, reason: "invalid_input" });
  assert.equal(empty.selects.length, 0);
  for (const userRows of refusedUsers) {
    const fake = createMemoryDatabase({ selectedRows: [userRows] });
    assert.deepEqual(await getAdminTotpPhoneChange({ userId: "user-1" }, fake.database), { ok: false, reason: "not_authorized" });
  }
  for (const totpRows of [[], [{ enabledAt: null, pendingSecretEncrypted: null }]]) {
    const fake = createMemoryDatabase({ selectedRows: [[activeAdmin], totpRows] });
    assert.deepEqual(await getAdminTotpPhoneChange({ userId: "user-1" }, fake.database), { ok: false, reason: "not_enabled" });
  }
});

test("getAdminTotpPhoneChange renvoie le secret en attente ou null", async () => {
  const pending = createMemoryDatabase({ selectedRows: [[activeAdmin], [{ ...enabledTotp, pendingSecretEncrypted: "v1:new" }]] });
  assert.deepEqual(await getAdminTotpPhoneChange({ userId: "user-1" }, pending.database), { ok: true, pendingSecretEncrypted: "v1:new" });
  const none = createMemoryDatabase({ selectedRows: [[activeAdmin], [{ ...enabledTotp, pendingSecretEncrypted: null }]] });
  assert.deepEqual(await getAdminTotpPhoneChange({ userId: "user-1" }, none.database), { ok: true, pendingSecretEncrypted: null });
});

test("startAdminTotpPhoneChange : entrée invalide sans transaction, compte refusé sans écrire", async () => {
  const empty = createMemoryDatabase();
  for (const input of [{ userId: "", pendingSecretEncrypted: "v1:new" }, { userId: "user-1", pendingSecretEncrypted: " " }, null as never]) {
    assert.deepEqual(await startAdminTotpPhoneChange(input, empty.database, NOW), { ok: false, reason: "invalid_input" });
  }
  assert.equal(empty.transactionCount, 0);
  for (const userRows of refusedUsers) {
    const fake = createMemoryDatabase({ selectedRows: [userRows] });
    assert.deepEqual(
      await startAdminTotpPhoneChange({ userId: "user-1", pendingSecretEncrypted: "v1:new" }, fake.database, NOW),
      { ok: false, reason: "not_authorized" },
    );
    assert.equal(fake.writes.length, 0);
  }
});

test("startAdminTotpPhoneChange enregistre le secret en attente d'une 2FA active, sans toucher au secret actif", async () => {
  const fake = createMemoryDatabase({ selectedRows: [[activeAdmin]], writeResults: [[{ userId: "user-1" }]] });
  assert.deepEqual(
    await startAdminTotpPhoneChange({ userId: "user-1", pendingSecretEncrypted: "v1:new" }, fake.database, NOW),
    { ok: true },
  );
  assert.equal(fake.selects[0].lock, "update");
  assert.equal(fake.writes.length, 1);
  assert.equal(fake.writes[0].table, schema.adminTotp);
  assert.deepEqual(fake.writes[0].values, { pendingSecretEncrypted: "v1:new", updatedAt: NOW });
  assert.ok(fake.writes[0].condition, "condition (utilisateur, enabled_at IS NOT NULL) obligatoire");
  const refused = createMemoryDatabase({ selectedRows: [[activeAdmin]], writeResults: [[]] });
  assert.deepEqual(
    await startAdminTotpPhoneChange({ userId: "user-1", pendingSecretEncrypted: "v1:new" }, refused.database, NOW),
    { ok: false, reason: "not_enabled" },
  );
});

test("confirmAdminTotpPhoneChange : entrée invalide sans transaction, compte refusé sans écrire", async () => {
  const empty = createMemoryDatabase();
  for (const input of [
    { userId: "", pendingSecretEncrypted: "v1:new", step: 1, recoveryCodeHashes: HASHES },
    { userId: "user-1", pendingSecretEncrypted: "", step: 1, recoveryCodeHashes: HASHES },
    { userId: "user-1", pendingSecretEncrypted: "v1:new", step: -1, recoveryCodeHashes: HASHES },
    { userId: "user-1", pendingSecretEncrypted: "v1:new", step: 1.5, recoveryCodeHashes: HASHES },
    { userId: "user-1", pendingSecretEncrypted: "v1:new", step: 1, recoveryCodeHashes: HASHES.slice(1) },
    { userId: "user-1", pendingSecretEncrypted: "v1:new", step: 1, recoveryCodeHashes: [...HASHES.slice(1), HASHES[1]] },
    { userId: "user-1", pendingSecretEncrypted: "v1:new", step: 1 } as never,
    null as never,
  ]) {
    assert.deepEqual(await confirmAdminTotpPhoneChange(input, empty.database, NOW), { ok: false, reason: "invalid_input" });
  }
  assert.equal(empty.transactionCount, 0);
  for (const userRows of refusedUsers) {
    const fake = createMemoryDatabase({ selectedRows: [userRows] });
    assert.deepEqual(
      await confirmAdminTotpPhoneChange({ userId: "user-1", pendingSecretEncrypted: "v1:new", step: 9, recoveryCodeHashes: HASHES }, fake.database, NOW),
      { ok: false, reason: "not_authorized" },
    );
    assert.equal(fake.writes.length, 0);
  }
});

test("confirmAdminTotpPhoneChange remplace le secret actif, mémorise le pas et remplace les codes de secours", async () => {
  const fake = createMemoryDatabase({ selectedRows: [[activeAdmin]], writeResults: [[{ userId: "user-1" }]] });
  assert.deepEqual(
    await confirmAdminTotpPhoneChange(
      { userId: "user-1", pendingSecretEncrypted: "v1:new", step: 59_000_001, recoveryCodeHashes: HASHES },
      fake.database,
      NOW,
    ),
    { ok: true },
  );
  assert.equal(fake.selects[0].lock, "update");
  assert.equal(fake.transactionCount, 1);
  assert.deepEqual(fake.writes.map((write) => [write.kind, write.table]), [
    ["update", schema.adminTotp],
    ["delete", schema.adminTotpRecoveryCodes],
    ["insert", schema.adminTotpRecoveryCodes],
  ]);
  assert.ok(fake.writes[1].condition, "suppression limitée à l'utilisateur");
  assert.deepEqual(
    fake.writes[2].values,
    HASHES.map((codeHash) => ({ userId: "user-1", codeHash, usedAt: null, createdAt: NOW })),
  );
  assert.deepEqual(fake.writes[0].values, {
    secretEncrypted: "v1:new",
    pendingSecretEncrypted: null,
    lastUsedStep: 59_000_001,
    updatedAt: NOW,
  });
  assert.ok(fake.writes[0].condition, "condition (utilisateur, même secret en attente, 2FA active) obligatoire");
  const stale = createMemoryDatabase({ selectedRows: [[activeAdmin]], writeResults: [[]] });
  assert.deepEqual(
    await confirmAdminTotpPhoneChange({ userId: "user-1", pendingSecretEncrypted: "v1:old", step: 1, recoveryCodeHashes: HASHES }, stale.database, NOW),
    { ok: false, reason: "not_pending" },
  );
  assert.equal(stale.writes.length, 1, "aucun code de secours écrit si le changement n'est plus en attente");
});

test("cancelAdminTotpPhoneChange efface seulement le secret en attente", async () => {
  const empty = createMemoryDatabase();
  assert.deepEqual(await cancelAdminTotpPhoneChange({ userId: "" }, empty.database, NOW), { ok: false, reason: "invalid_input" });
  assert.equal(empty.transactionCount, 0);
  for (const userRows of refusedUsers) {
    const fake = createMemoryDatabase({ selectedRows: [userRows] });
    assert.deepEqual(await cancelAdminTotpPhoneChange({ userId: "user-1" }, fake.database, NOW), { ok: false, reason: "not_authorized" });
    assert.equal(fake.writes.length, 0);
  }
  const fake = createMemoryDatabase({ selectedRows: [[activeAdmin]], writeResults: [[{ userId: "user-1" }]] });
  assert.deepEqual(await cancelAdminTotpPhoneChange({ userId: "user-1" }, fake.database, NOW), { ok: true });
  assert.deepEqual(fake.writes[0].values, { pendingSecretEncrypted: null, updatedAt: NOW });
  assert.ok(fake.writes[0].condition);
});
