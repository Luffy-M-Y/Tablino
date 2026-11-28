import assert from "node:assert/strict";
import test from "node:test";
import {
  listAdminTotpResetTargets,
  purgeExpiredAdminTotpResetAudit,
  resetAdminTotp,
} from "../src/admin-totp-reset";
import * as schema from "../src/schema";

// Harnais : les lignes simulées sont rendues dans l'ordre des requêtes ; le where n'est pas exécuté.
type WriteRecord = {
  kind: "insert" | "delete";
  table: unknown;
  values?: unknown;
  condition?: unknown;
};

function createMemoryDatabase({
  selectedRows = [],
  insertResults = [],
}: {
  selectedRows?: unknown[][];
  insertResults?: unknown[][];
} = {}) {
  const selects: Array<{ table?: unknown; joins: unknown[]; lock?: "update" }> = [];
  const writes: WriteRecord[] = [];
  let transactionCount = 0;

  const select = () => {
    const record: { table?: unknown; joins: unknown[]; lock?: "update" } = { joins: [] };
    selects.push(record);
    const query = {
      from: (table: unknown) => {
        record.table = table;
        return query;
      },
      leftJoin: (table: unknown) => {
        record.joins.push(table);
        return query;
      },
      where: () => query,
      for: (lock: "update") => {
        record.lock = lock;
        return query;
      },
      orderBy: async () => selectedRows.shift() ?? [],
      limit: async () => selectedRows.shift() ?? [],
    };
    return query;
  };

  const del = (table: unknown) => {
    const record: WriteRecord = { kind: "delete", table };
    writes.push(record);
    const chain = {
      where: (condition: unknown) => {
        record.condition = condition;
        return chain;
      },
    };
    return chain;
  };

  const tx = {
    select,
    delete: del,
    insert: (table: unknown) => {
      const record: WriteRecord = { kind: "insert", table };
      writes.push(record);
      const chain = {
        values: (values: unknown) => {
          record.values = values;
          return chain;
        },
        returning: async () => insertResults.shift() ?? [],
      };
      return chain;
    },
  };

  return {
    database: {
      select,
      delete: del,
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
const chief = { id: "chief", email: "chief@tablino.test", role: "super_admin", revokedAt: null };
const editor = { id: "editor", email: "editor@tablino.test", role: "super_admin_editor", revokedAt: null };
const uniAdmin = { id: "uni", email: "uni@tablino.test", role: "university_admin", revokedAt: null };

// ─── listAdminTotpResetTargets ────────────────────────────────────────────────

test("listAdminTotpResetTargets renvoie éditeurs, lecteurs et admins d'université avec l'état de la 2FA", async () => {
  const fake = createMemoryDatabase({
    selectedRows: [[
      { id: "e", email: "e@t.test", role: "super_admin_editor", revokedAt: null, universityName: null, totpUserId: "e", enabledAt: NOW },
      { id: "l", email: "l@t.test", role: "super_admin_lector", revokedAt: null, universityName: null, totpUserId: null, enabledAt: null },
      { id: "u", email: "u@t.test", role: "university_admin", revokedAt: null, universityName: "ISCOM", totpUserId: "u", enabledAt: null },
      { id: "c", email: "c@t.test", role: "super_admin", revokedAt: null, universityName: null, totpUserId: null, enabledAt: null },
      { id: "s", email: "s@t.test", role: "student", revokedAt: null, universityName: "ISCOM", totpUserId: null, enabledAt: null },
      { id: "r", email: "r@t.test", role: "university_admin", revokedAt: NOW, universityName: "ISCOM", totpUserId: null, enabledAt: null },
    ]],
  });
  assert.deepEqual(await listAdminTotpResetTargets(fake.database), [
    { id: "e", email: "e@t.test", role: "super_admin_editor", universityName: null, totpStatus: "enabled" },
    { id: "l", email: "l@t.test", role: "super_admin_lector", universityName: null, totpStatus: "none" },
    { id: "u", email: "u@t.test", role: "university_admin", universityName: "ISCOM", totpStatus: "pending" },
  ]);
  assert.equal(fake.selects[0].table, schema.users);
  assert.deepEqual(fake.selects[0].joins, [schema.universities, schema.adminTotp]);
});

// ─── resetAdminTotp ───────────────────────────────────────────────────────────

test("resetAdminTotp refuse une entrée invalide ou sa propre 2FA sans transaction", async () => {
  const fake = createMemoryDatabase();
  for (const input of [{ actorId: "", targetId: "x" }, { actorId: "chief", targetId: " " }, null as never]) {
    assert.deepEqual(await resetAdminTotp(input, fake.database, NOW), { ok: false, reason: "invalid_input" });
  }
  assert.deepEqual(await resetAdminTotp({ actorId: "chief", targetId: "chief" }, fake.database, NOW), { ok: false, reason: "self_reset" });
  assert.equal(fake.transactionCount, 0);
});

test("resetAdminTotp refuse un acteur absent, révoqué, sans e-mail ou qui n'est pas le super admin", async () => {
  const actors = [
    [],
    [{ ...chief, revokedAt: NOW }],
    [{ ...chief, email: "" }],
    [editor],
    [{ ...uniAdmin }],
  ];
  for (const actorRows of actors) {
    const fake = createMemoryDatabase({ selectedRows: [actorRows] });
    assert.deepEqual(await resetAdminTotp({ actorId: "actor", targetId: "uni" }, fake.database, NOW), { ok: false, reason: "not_allowed" });
    assert.equal(fake.selects.length, 1);
    assert.equal(fake.selects[0].lock, "update");
    assert.equal(fake.writes.length, 0);
  }
});

test("resetAdminTotp refuse une cible absente, révoquée, le chef, un étudiant ou sans e-mail", async () => {
  const cases: Array<[unknown[], string]> = [
    [[], "target_not_found"],
    [[{ ...uniAdmin, id: "chief" }], "self_reset"],
    [[{ ...uniAdmin, revokedAt: NOW }], "target_revoked"],
    [[{ ...chief, id: "other-chief" }], "target_not_allowed"],
    [[{ ...uniAdmin, role: "student" }], "target_not_allowed"],
    [[{ ...uniAdmin, email: "" }], "target_not_allowed"],
  ];
  for (const [targetRows, reason] of cases) {
    const fake = createMemoryDatabase({ selectedRows: [[chief], targetRows] });
    assert.deepEqual(await resetAdminTotp({ actorId: "chief", targetId: "uni" }, fake.database, NOW), { ok: false, reason });
    assert.equal(fake.selects[1].lock, "update");
    assert.equal(fake.writes.length, 0);
  }
});

test("resetAdminTotp refuse une cible sans 2FA (rien à remettre à zéro) sans écrire", async () => {
  const fake = createMemoryDatabase({ selectedRows: [[chief], [uniAdmin], []] });
  assert.deepEqual(await resetAdminTotp({ actorId: "chief", targetId: "uni" }, fake.database, NOW), { ok: false, reason: "not_enrolled" });
  assert.equal(fake.selects[2].table, schema.adminTotp);
  assert.equal(fake.selects[2].lock, "update");
  assert.equal(fake.writes.length, 0);
});

test("resetAdminTotp supprime codes, 2FA et sessions de la cible puis écrit le journal, en une transaction", async () => {
  for (const target of [uniAdmin, editor, { ...editor, id: "lector", role: "super_admin_lector" }]) {
    const fake = createMemoryDatabase({
      selectedRows: [[chief], [target], [{ userId: target.id }]],
      insertResults: [[{ id: "audit-1" }]],
    });
    assert.deepEqual(
      await resetAdminTotp({ actorId: "chief", targetId: target.id }, fake.database, NOW),
      { ok: true, auditId: "audit-1" },
    );
    assert.equal(fake.transactionCount, 1);
    assert.deepEqual(fake.writes.map((write) => [write.kind, write.table]), [
      ["delete", schema.adminTotpRecoveryCodes],
      ["delete", schema.adminTotp],
      ["delete", schema.sessions],
      ["insert", schema.adminTotpResetAudit],
    ]);
    for (const write of fake.writes.slice(0, 3)) assert.ok(write.condition, "suppression limitée à la cible");
    assert.deepEqual(fake.writes[3].values, {
      targetUserId: target.id,
      actorUserId: "chief",
      targetEmail: target.email,
      actorEmail: "chief@tablino.test",
      targetRole: target.role,
      actorRole: "super_admin",
      source: "admin",
      createdAt: NOW,
      expiresAt: new Date("2027-11-28T10:00:00.000Z"),
    });
  }
});

test("resetAdminTotp échoue (annulation) si le journal n'est pas écrit", async () => {
  const fake = createMemoryDatabase({ selectedRows: [[chief], [uniAdmin], [{ userId: "uni" }]], insertResults: [[]] });
  await assert.rejects(resetAdminTotp({ actorId: "chief", targetId: "uni" }, fake.database, NOW));
});

test("purgeExpiredAdminTotpResetAudit supprime seulement par date d'expiration", async () => {
  const fake = createMemoryDatabase();
  await purgeExpiredAdminTotpResetAudit(NOW, fake.database);
  assert.equal(fake.writes.length, 1);
  assert.equal(fake.writes[0].kind, "delete");
  assert.equal(fake.writes[0].table, schema.adminTotpResetAudit);
  assert.ok(fake.writes[0].condition);
});
