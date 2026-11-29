import assert from "node:assert/strict";
import test from "node:test";
import { listActiveUniversitiesForVitrine } from "../src/university-search";

type SelectQuery = {
  from: (table: unknown) => SelectQuery;
  where: (condition: unknown) => SelectQuery;
  orderBy: (order: unknown) => SelectQuery;
  limit: (count: number) => Promise<unknown[]>;
};

function createMemoryDatabase(rows: unknown[] = []) {
  const selects: Array<{ table?: unknown; condition?: unknown; order?: unknown; limitCount?: number }> = [];

  const buildSelectQuery = (): SelectQuery => {
    const record: { table?: unknown; condition?: unknown; order?: unknown; limitCount?: number } = {};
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
      orderBy: (order) => {
        record.order = order;
        return query;
      },
      limit: async (count) => {
        record.limitCount = count;
        return rows;
      },
    };
    return query;
  };

  return {
    database: { select: buildSelectQuery } as never,
    selects,
    get selectCount() {
      return selects.length;
    },
  };
}

test("listActiveUniversitiesForVitrine returns the public fields of active universities", async () => {
  const fake = createMemoryDatabase([
    { id: "uni-1", name: "Institut Supérieur de la Communication", acronym: "ISCOM", locality: null, slug: "iscom", status: "active" },
    { id: "uni-2", name: "Université Technologique", acronym: "UTM", locality: "Ouaga", slug: "utm-ouaga", status: "active" },
  ]);
  const res = await listActiveUniversitiesForVitrine(fake.database);
  assert.deepEqual(res, [
    { id: "uni-1", name: "Institut Supérieur de la Communication", acronym: "ISCOM", locality: null, slug: "iscom" },
    { id: "uni-2", name: "Université Technologique", acronym: "UTM", locality: "Ouaga", slug: "utm-ouaga" },
  ]);
  assert.equal(fake.selectCount, 1);
  assert.equal(fake.selects[0].limitCount, 500);
});

test("listActiveUniversitiesForVitrine drops non-active universities and missing acronyms", async () => {
  const fake = createMemoryDatabase([
    { name: "En attente", acronym: "ATT", locality: null, slug: "u-111111111111", status: "pending" },
    { name: "Approuvée", acronym: "APP", locality: null, slug: "u-222222222222", status: "approved" },
    { name: "Sans acronyme", acronym: null, locality: null, slug: "demo-universite", status: "active" },
    { name: "Active", acronym: "ACT", locality: null, slug: "act", status: "active" },
  ]);
  const res = await listActiveUniversitiesForVitrine(fake.database);
  assert.deepEqual(res.map((university) => university.slug), ["act"]);
});

test("listActiveUniversitiesForVitrine never exposes the status or other columns", async () => {
  const fake = createMemoryDatabase([
    { id: "uni-1", name: "Active", acronym: "ACT", locality: null, slug: "act", status: "active", phone: "+226 00 00 00 00" },
  ]);
  const [university] = await listActiveUniversitiesForVitrine(fake.database);
  assert.deepEqual(Object.keys(university).sort(), ["acronym", "id", "locality", "name", "slug"]);
});

test("listActiveUniversitiesForVitrine returns an empty list when nothing is active", async () => {
  const fake = createMemoryDatabase([]);
  assert.deepEqual(await listActiveUniversitiesForVitrine(fake.database), []);
});
