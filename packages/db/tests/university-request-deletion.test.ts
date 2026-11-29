import assert from "node:assert/strict";
import test from "node:test";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import {
  deletePendingUniversityRequest,
  type DeletePendingUniversityRequestDependencies,
} from "../src/university-request-deletion";
import * as schema from "../src/schema";

type Query = {
  from: (table: unknown) => Query;
  where: (condition: unknown) => Query;
  for: (lock: "update") => Query;
  limit: (count: number) => Promise<unknown[]>;
  then: (onFulfilled?: ((value: unknown) => unknown) | null, onRejected?: ((reason: unknown) => unknown) | null) => Promise<unknown>;
};

function createMemoryDatabase({
  selectedRows = [],
  deleteResults = [],
  deleteError,
}: {
  selectedRows?: unknown[][];
  deleteResults?: unknown[][];
  deleteError?: unknown;
} = {}) {
  const selects: Array<{ table?: unknown; condition?: unknown; lock?: string }> = [];
  const deletes: Array<{ table: unknown; condition?: unknown }> = [];
  let transactionCount = 0;

  const select = (): Query => {
    const record: { table?: unknown; condition?: unknown; lock?: string } = {};
    selects.push(record);
    const query: Query = {
      from: (table) => { record.table = table; return query; },
      where: (condition) => { record.condition = condition; return query; },
      for: (lock) => { record.lock = lock; return query; },
      limit: async () => selectedRows.shift() ?? [],
      then: (onFulfilled, onRejected) => Promise.resolve(selectedRows.shift() ?? []).then(onFulfilled, onRejected),
    };
    return query;
  };

  const tx = {
    select,
    delete: (table: unknown) => {
      const record: { table: unknown; condition?: unknown } = { table };
      deletes.push(record);
      const chain = {
        where: (condition: unknown) => { record.condition = condition; return chain; },
        returning: async () => {
          if (deleteError) throw deleteError;
          return deleteResults.shift() ?? [];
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
    deletes,
    get transactionCount() { return transactionCount; },
  };
}

function createDependencies({ allowed = true, passwordOk = true } = {}) {
  const calls = { checks: [] as string[], failures: [] as string[], verifies: 0 };
  const dependencies: DeletePendingUniversityRequestDependencies = {
    checkRateLimit: async (_action, identifier) => { calls.checks.push(identifier); return { allowed }; },
    recordFailure: async (_action, identifier) => { calls.failures.push(identifier); },
    verifyPassword: () => { calls.verifies++; return passwordOk; },
  };
  return { dependencies, calls };
}

const dialect = new PgDialect();
const render = (condition: unknown) => dialect.sqlToQuery(condition as SQL);
const CHIEF = [{ role: "super_admin", passwordHash: "hash" }];
const input = { actorId: "chief", universityId: "u-1", password: "secret" };

test("suppression de demande : entrée ou mot de passe invalide, aucune lecture", async () => {
  const fake = createMemoryDatabase();
  const { dependencies } = createDependencies();
  for (const bad of [{ ...input, actorId: " " }, { ...input, universityId: "" }, { ...input, universityId: 4 as never }]) {
    assert.deepEqual(await deletePendingUniversityRequest(bad, fake.database, dependencies), { ok: false, reason: "invalid_input" });
  }
  assert.deepEqual(await deletePendingUniversityRequest(null as never, fake.database, dependencies), { ok: false, reason: "invalid_input" });
  for (const password of ["", 42, "x".repeat(257)]) {
    assert.deepEqual(await deletePendingUniversityRequest({ ...input, password }, fake.database, dependencies), { ok: false, reason: "invalid_password" });
  }
  assert.equal(fake.selects.length, 0);
  assert.equal(fake.transactionCount, 0);
});

test("suppression de demande : refus pour tout autre rôle que le super admin actif", async () => {
  for (const rows of [[], [{ role: "super_admin_editor", passwordHash: "hash" }], [{ role: "university_admin", passwordHash: "hash" }]]) {
    const fake = createMemoryDatabase({ selectedRows: [rows] });
    const { dependencies, calls } = createDependencies();
    assert.deepEqual(await deletePendingUniversityRequest(input, fake.database, dependencies), { ok: false, reason: "not_allowed" });
    assert.equal(calls.verifies, 0);
    assert.equal(fake.transactionCount, 0);
    const rendered = render(fake.selects[0]?.condition);
    assert.match(rendered.sql, /"users"\."id" = \$\d/);
    assert.match(rendered.sql, /"users"\."revoked_at" is null/);
  }
});

test("suppression de demande : super admin sans mot de passe refusé", async () => {
  const fake = createMemoryDatabase({ selectedRows: [[{ role: "super_admin", passwordHash: null }]] });
  const { dependencies } = createDependencies();
  assert.deepEqual(await deletePendingUniversityRequest(input, fake.database, dependencies), { ok: false, reason: "no_password" });
  assert.equal(fake.transactionCount, 0);
});

test("suppression de demande : essais épuisés refusés avant toute vérification", async () => {
  const fake = createMemoryDatabase({ selectedRows: [CHIEF] });
  const { dependencies, calls } = createDependencies({ allowed: false });
  assert.deepEqual(await deletePendingUniversityRequest(input, fake.database, dependencies), { ok: false, reason: "rate_limited" });
  assert.deepEqual(calls.checks, ["university-request-delete:chief"]);
  assert.equal(calls.verifies, 0);
  assert.equal(fake.transactionCount, 0);
});

test("suppression de demande : mauvais mot de passe compté, aucune suppression", async () => {
  const fake = createMemoryDatabase({ selectedRows: [CHIEF] });
  const { dependencies, calls } = createDependencies({ passwordOk: false });
  assert.deepEqual(await deletePendingUniversityRequest(input, fake.database, dependencies), { ok: false, reason: "invalid_password" });
  assert.deepEqual(calls.failures, ["university-request-delete:chief"]);
  assert.equal(fake.transactionCount, 0);
  assert.equal(fake.deletes.length, 0);
});

test("suppression de demande : université inconnue ou non en attente refusée", async () => {
  for (const [rows, reason] of [[[], "not_found"], [[{ id: "u-1", status: "approved" }], "not_pending"], [[{ id: "u-1", status: "active" }], "not_pending"]] as const) {
    const fake = createMemoryDatabase({ selectedRows: [CHIEF, [...rows]] });
    const { dependencies } = createDependencies();
    assert.deepEqual(await deletePendingUniversityRequest(input, fake.database, dependencies), { ok: false, reason });
    assert.equal(fake.deletes.length, 0);
    assert.equal(fake.selects[1]?.lock, "update");
  }
});

test("suppression de demande : un autre compte rattaché (étudiant) bloque la suppression", async () => {
  const fake = createMemoryDatabase({
    selectedRows: [CHIEF, [{ id: "u-1", status: "pending" }], [{ id: "a", role: "university_admin" }, { id: "s", role: "student" }]],
  });
  const { dependencies } = createDependencies();
  assert.deepEqual(await deletePendingUniversityRequest(input, fake.database, dependencies), { ok: false, reason: "has_data" });
  assert.equal(fake.deletes.length, 0);
});

test("suppression de demande : admins puis université en attente supprimés", async () => {
  const fake = createMemoryDatabase({
    selectedRows: [CHIEF, [{ id: "u-1", status: "pending" }], [{ id: "a", role: "university_admin" }]],
    deleteResults: [[{ id: "a" }], [{ id: "u-1" }]],
  });
  const { dependencies, calls } = createDependencies();
  assert.deepEqual(await deletePendingUniversityRequest({ ...input, universityId: " u-1 " }, fake.database, dependencies), { ok: true, deletedAdmins: 1 });
  assert.equal(calls.verifies, 1);
  assert.equal(fake.deletes.length, 2);
  assert.equal(fake.deletes[0]?.table, schema.users);
  const usersCondition = render(fake.deletes[0]?.condition);
  assert.match(usersCondition.sql, /"users"\."university_id" = \$\d and "users"\."role" = \$\d/);
  assert.deepEqual(usersCondition.params, ["u-1", "university_admin"]);
  assert.equal(fake.deletes[1]?.table, schema.universities);
  const universityCondition = render(fake.deletes[1]?.condition);
  assert.match(universityCondition.sql, /"universities"\."id" = \$\d and "universities"\."status" = \$\d/);
  assert.deepEqual(universityCondition.params, ["u-1", "pending"]);
});

test("suppression de demande : donnée liée (clé étrangère 23503) → has_data, autre erreur relancée", async () => {
  const fkError = Object.assign(new Error("Failed query"), { cause: { code: "23503" } });
  const fake = createMemoryDatabase({
    selectedRows: [CHIEF, [{ id: "u-1", status: "pending" }], []],
    deleteError: fkError,
  });
  const { dependencies } = createDependencies();
  assert.deepEqual(await deletePendingUniversityRequest(input, fake.database, dependencies), { ok: false, reason: "has_data" });

  const other = createMemoryDatabase({
    selectedRows: [CHIEF, [{ id: "u-1", status: "pending" }], []],
    deleteError: new Error("boom"),
  });
  await assert.rejects(deletePendingUniversityRequest(input, other.database, createDependencies().dependencies), /boom/);
});

test("suppression de demande : université non supprimée → erreur (transaction annulée)", async () => {
  const fake = createMemoryDatabase({
    selectedRows: [CHIEF, [{ id: "u-1", status: "pending" }], []],
    deleteResults: [[], []],
  });
  await assert.rejects(deletePendingUniversityRequest(input, fake.database, createDependencies().dependencies), /pending_university_delete_failed/);
});
