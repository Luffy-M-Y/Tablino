import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startIntegrationDatabase, type IntegrationDatabase } from "./_pglite";

let database: IntegrationDatabase;

before(async () => {
  database = await startIntegrationDatabase();
});

after(async () => {
  await database.stop();
});

test("all migrations apply and the app client reaches the disposable database", async () => {
  const { db } = await import("../src/client");
  const { sql } = await import("drizzle-orm");
  const result = await db.execute(sql`select count(*)::int as n from information_schema.tables where table_schema = 'public'`);
  const tables = (result.rows[0] as { n: number }).n;
  assert.ok(tables >= 20, `tables publiques : ${tables}`);
  const roles = await db.execute(sql`select unnest(enum_range(null::role))::text as r`);
  assert.deepEqual(
    roles.rows.map((row) => (row as { r: string }).r).sort(),
    ["student", "super_admin", "super_admin_editor", "super_admin_lector", "university_admin"],
  );
});
