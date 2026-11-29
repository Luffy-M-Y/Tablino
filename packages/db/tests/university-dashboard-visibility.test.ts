import assert from "node:assert/strict";
import test from "node:test";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { setUniversityDashboardHidden } from "../src/university-dashboard-visibility";
import * as schema from "../src/schema";

type SelectQuery = {
  from: (table: unknown) => SelectQuery;
  where: (condition: unknown) => SelectQuery;
  limit: (count: number) => Promise<unknown[]>;
};

type UpdateChain = {
  set: (values: Record<string, unknown>) => UpdateChain;
  where: (condition: unknown) => UpdateChain;
  returning: (selection: Record<string, unknown>) => Promise<unknown[]>;
};

function createMemoryDatabase({
  selectedRows = [],
  updateResults = [],
}: {
  selectedRows?: unknown[][];
  updateResults?: unknown[][];
} = {}) {
  const selects: Array<{ table?: unknown; condition?: unknown }> = [];
  const updates: Array<{ table?: unknown; values?: Record<string, unknown>; condition?: unknown }> = [];
  let transactionCount = 0;

  const buildSelectQuery = (): SelectQuery => {
    const record: { table?: unknown; condition?: unknown } = {};
    selects.push(record);
    const query: SelectQuery = {
      from: (table) => {
        record.table = table;
        return query;
      },
      where: (condition) => {
        record.condition = condition;
        return query;
      },
      limit: async () => selectedRows.shift() ?? [],
    };
    return query;
  };

  const tx = {
    select: buildSelectQuery,
    update: (table: unknown) => {
      const record: { table?: unknown; values?: Record<string, unknown>; condition?: unknown } = { table };
      updates.push(record);
      const chain: UpdateChain = {
        set: (values) => {
          record.values = values;
          return chain;
        },
        where: (condition) => {
          record.condition = condition;
          return chain;
        },
        returning: async () => updateResults.shift() ?? [],
      };
      return chain;
    },
  };

  return {
    database: {
      transaction: async (callback: (transaction: typeof tx) => Promise<unknown>) => {
        transactionCount++;
        return callback(tx);
      },
    } as never,
    selects,
    updates,
    get transactionCount() {
      return transactionCount;
    },
  };
}

const dialect = new PgDialect();
function renderCondition(condition: unknown) {
  return dialect.sqlToQuery(condition as SQL);
}

const NOW = new Date("2026-11-29T10:00:00.000Z");
const validInput = { userId: "user-chief", universityId: "u-1", hidden: true };

test("corbeille : entrée invalide refusée sans transaction", async () => {
  const fake = createMemoryDatabase();
  const invalidInputs = [
    { ...validInput, userId: "   " },
    { ...validInput, userId: 42 as never },
    { ...validInput, universityId: "" },
    { ...validInput, hidden: "true" as never },
    { ...validInput, hidden: undefined as never },
  ];
  for (const input of invalidInputs) {
    assert.deepEqual(await setUniversityDashboardHidden(input, fake.database, NOW), { ok: false, reason: "invalid_input" });
  }
  assert.deepEqual(await setUniversityDashboardHidden(null as never, fake.database, NOW), { ok: false, reason: "invalid_input" });
  assert.equal(fake.transactionCount, 0);
  assert.equal(fake.selects.length, 0);
  assert.equal(fake.updates.length, 0);
});

test("corbeille : refus si le demandeur n'est pas un super admin actif, aucune écriture", async () => {
  const fake = createMemoryDatabase({ selectedRows: [[]] });
  const result = await setUniversityDashboardHidden(validInput, fake.database, NOW);
  assert.deepEqual(result, { ok: false, reason: "not_authorized" });
  assert.equal(fake.transactionCount, 1);
  assert.equal(fake.updates.length, 0);

  const actorCheck = fake.selects[0];
  assert.equal(actorCheck?.table, schema.users);
  const rendered = renderCondition(actorCheck?.condition);
  assert.match(rendered.sql, /"users"\."id" = \$\d/);
  assert.match(rendered.sql, /"users"\."role" = \$\d/);
  assert.match(rendered.sql, /"users"\."revoked_at" is null/);
  assert.deepEqual(rendered.params, ["user-chief", "super_admin"]);
});

test("corbeille : université inconnue → not_found", async () => {
  const fake = createMemoryDatabase({ selectedRows: [[{ id: "user-chief" }]], updateResults: [[]] });
  const result = await setUniversityDashboardHidden(validInput, fake.database, NOW);
  assert.deepEqual(result, { ok: false, reason: "not_found" });
  assert.equal(fake.updates.length, 1);
});

test("corbeille : retirer pose la date, sur la seule université visée", async () => {
  const fake = createMemoryDatabase({ selectedRows: [[{ id: "user-chief" }]], updateResults: [[{ id: "u-1" }]] });
  const result = await setUniversityDashboardHidden({ ...validInput, universityId: " u-1 " }, fake.database, NOW);
  assert.deepEqual(result, { ok: true, hidden: true });
  assert.equal(fake.updates.length, 1);
  assert.equal(fake.updates[0]?.table, schema.universities);
  assert.deepEqual(fake.updates[0]?.values, { dashboardHiddenAt: NOW });
  const rendered = renderCondition(fake.updates[0]?.condition);
  assert.match(rendered.sql, /"universities"\."id" = \$\d/);
  assert.deepEqual(rendered.params, ["u-1"]);
});

test("corbeille : restaurer remet la date à null", async () => {
  const fake = createMemoryDatabase({ selectedRows: [[{ id: "user-chief" }]], updateResults: [[{ id: "u-1" }]] });
  const result = await setUniversityDashboardHidden({ ...validInput, hidden: false }, fake.database, NOW);
  assert.deepEqual(result, { ok: true, hidden: false });
  assert.deepEqual(fake.updates[0]?.values, { dashboardHiddenAt: null });
});
