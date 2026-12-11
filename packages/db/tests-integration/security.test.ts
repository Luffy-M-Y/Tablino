// Sécurité côté base, sur vrai PostgreSQL : limites de tentatives, compte révoqué,
// cloisonnement entre universités, paiement, protection du compte chef.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { startIntegrationDatabase, type IntegrationDatabase } from "./_pglite";
import { insertUniversity, insertUser } from "./_fixtures";

let database: IntegrationDatabase;
let attempts: typeof import("../src/auth-attempts");
let subscriptions: typeof import("../src/subscriptions");
let partnership: typeof import("../src/university-partnership");
let db: typeof import("../src/client").db;
let schema: typeof import("../src/schema");
let orm: typeof import("drizzle-orm");

const MINUTE = 60 * 1000;

before(async () => {
  database = await startIntegrationDatabase();
  attempts = await import("../src/auth-attempts");
  subscriptions = await import("../src/subscriptions");
  partnership = await import("../src/university-partnership");
  db = (await import("../src/client")).db;
  schema = await import("../src/schema");
  orm = await import("drizzle-orm");
});

after(async () => {
  await database.stop();
});

describe("limites de tentatives (vraie requête SQL)", () => {
  test("connexion : bloquée au 5e échec pendant 15 min, puis libre", async () => {
    const t0 = new Date();
    const id = "victim@tablino.invalid";
    for (let index = 1; index <= 4; index += 1) {
      const result = await attempts.recordFailure("login", id, t0);
      assert.equal(result.attempts, index);
      assert.equal(result.blockedUntil, null);
      assert.equal((await attempts.checkRateLimit("login", id, t0)).allowed, true);
    }
    const fifth = await attempts.recordFailure("login", id, t0);
    assert.equal(fifth.blockedUntil?.getTime(), t0.getTime() + 15 * MINUTE);
    assert.equal((await attempts.checkRateLimit("login", id, new Date(t0.getTime() + 14 * MINUTE))).allowed, false);
    // Un échec pendant le blocage ne le prolonge pas.
    const during = await attempts.recordFailure("login", id, new Date(t0.getTime() + 5 * MINUTE));
    assert.equal(during.blockedUntil?.getTime(), t0.getTime() + 15 * MINUTE);
    assert.equal((await attempts.checkRateLimit("login", id, new Date(t0.getTime() + 15 * MINUTE + 1))).allowed, true);
  });

  test("la fenêtre se réinitialise : 4 échecs, 16 min plus tard le compteur repart à 1", async () => {
    const t0 = new Date();
    const id = "slow@tablino.invalid";
    for (let index = 0; index < 4; index += 1) await attempts.recordFailure("login", id, t0);
    const later = await attempts.recordFailure("login", id, new Date(t0.getTime() + 16 * MINUTE));
    assert.equal(later.attempts, 1);
    assert.equal(later.blockedUntil, null);
  });

  test("identifiants et actions cloisonnés ; casse ignorée ; remise à zéro après succès", async () => {
    const t0 = new Date();
    for (let index = 0; index < 5; index += 1) await attempts.recordFailure("login", "Case@Tablino.invalid", t0);
    assert.equal((await attempts.checkRateLimit("login", "case@tablino.invalid", t0)).allowed, false);
    assert.equal((await attempts.checkRateLimit("login", "other@tablino.invalid", t0)).allowed, true);
    assert.equal((await attempts.checkRateLimit("verify_code", "case@tablino.invalid", t0)).allowed, true);
    await attempts.resetAttempts("login", "case@tablino.invalid");
    assert.equal((await attempts.checkRateLimit("login", "case@tablino.invalid", t0)).allowed, true);
  });

  test("adresse IP : seul un hachage avec secret est stocké, jamais l'adresse", async () => {
    await attempts.recordFailure("login_ip", "198.51.100.23");
    const rows = await db.select({ keyHash: schema.authAttempts.keyHash }).from(schema.authAttempts);
    assert.ok(rows.every((row) => /^[0-9a-f]{64}$/.test(row.keyHash)));
    assert.ok(rows.every((row) => !row.keyHash.includes("198.51")));
  });
});

describe("comptes révoqués et cloisonnement", () => {
  test("essai gratuit : refusé à un révoqué, à une autre université, et une seule fois", async () => {
    const university = await insertUniversity();
    const other = await insertUniversity();
    const revoked = await insertUser({ role: "student", universityId: university.id, revoked: true });
    const studentUser = await insertUser({ role: "student", universityId: university.id });
    const admin = await insertUser({ role: "university_admin", universityId: university.id });
    assert.deepEqual(await subscriptions.startTrial(university.id, revoked.id), { ok: false, reason: "revoked" });
    assert.deepEqual(await subscriptions.startTrial(other.id, studentUser.id), { ok: false, reason: "not_found" });
    assert.deepEqual(await subscriptions.startTrial(university.id, admin.id), { ok: false, reason: "not_found" });
    assert.equal((await subscriptions.startTrial(university.id, studentUser.id)).ok, true);
    assert.deepEqual(await subscriptions.startTrial(university.id, studentUser.id), { ok: false, reason: "trial_already_used" });
  });

  test("paiement vérifié : montant exact, révoqué refusé, transaction rejouée sans double crédit", async () => {
    const university = await insertUniversity();
    const studentUser = await insertUser({ role: "student", universityId: university.id });
    const revoked = await insertUser({ role: "student", universityId: university.id, revoked: true });
    const base = { universityId: university.id, plan: "premium_pro", provider: "geniuspay", amountXof: 499 };
    assert.deepEqual(
      await subscriptions.recordVerifiedPayment({ ...base, userId: studentUser.id, transactionId: "TX-1", amountXof: 1 }),
      { ok: false, reason: "amount_mismatch" },
    );
    assert.deepEqual(
      await subscriptions.recordVerifiedPayment({ ...base, userId: revoked.id, transactionId: "TX-2" }),
      { ok: false, reason: "revoked" },
    );
    const first = await subscriptions.recordVerifiedPayment({ ...base, userId: studentUser.id, transactionId: "TX-3" });
    assert.equal(first.ok && !first.duplicate, true);
    const [afterFirst] = await db.select({ until: schema.users.subscriptionExpiresAt })
      .from(schema.users).where(orm.eq(schema.users.id, studentUser.id));
    const replay = await subscriptions.recordVerifiedPayment({ ...base, userId: studentUser.id, transactionId: "TX-3" });
    assert.deepEqual(replay, { ok: true, duplicate: true });
    const [afterReplay] = await db.select({ until: schema.users.subscriptionExpiresAt })
      .from(schema.users).where(orm.eq(schema.users.id, studentUser.id));
    assert.equal(afterReplay.until?.getTime(), afterFirst.until?.getTime());
    const paid = await db.select().from(schema.subscriptions).where(orm.eq(schema.subscriptions.transactionId, "TX-3"));
    assert.equal(paid.length, 1);
    if (first.ok && !first.duplicate) {
      assert.equal(first.universityAmount + first.platformAmount, 499);
    }
  });

  test("partenariat : admin révoqué ou d'une autre université refusé, université non approuvée refusée", async () => {
    const approved = await insertUniversity({ status: "approved" });
    const active = await insertUniversity({ status: "active" });
    const revokedAdmin = await insertUser({ role: "university_admin", universityId: approved.id, revoked: true });
    const foreignAdmin = await insertUser({ role: "university_admin", universityId: active.id });
    const activeAdmin = await insertUser({ role: "university_admin", universityId: active.id });
    const input = { operator: "orange", holderName: "Test", numberEncrypted: "chiffre", contractVersion: "v1" };
    for (const userId of [revokedAdmin.id, foreignAdmin.id]) {
      const result = await partnership.completeUniversityPartnership({ ...input, userId, universityId: approved.id });
      assert.deepEqual(result, { ok: false, reason: "not_authorized" });
    }
    const notApproved = await partnership.completeUniversityPartnership({ ...input, userId: activeAdmin.id, universityId: active.id });
    assert.equal(notApproved.ok, false);
    const [row] = await db.select({ status: schema.universities.status }).from(schema.universities)
      .where(orm.eq(schema.universities.id, approved.id));
    assert.equal(row.status, "approved");
  });
});

describe("compte chef (trigger et index réels)", () => {
  test("un seul super admin possible", async () => {
    await insertUser({ role: "super_admin" });
    assert.match(
      await database.expectSqlError("insert into users (email, role) values ('second-chief@tablino.invalid', 'super_admin')"),
      /users_single_super_admin_uq/,
    );
  });

  test("ni suppression, ni changement de rôle, ni révocation du chef sans dérogation", async () => {
    const [chief] = await database.query<{ id: string }>("select id from users where role = 'super_admin'");
    assert.match(
      await database.expectSqlError("delete from users where id = $1", [chief.id]), /Cannot delete the super_admin/);
    assert.match(
      await database.expectSqlError("update users set role = 'super_admin_editor' where id = $1", [chief.id]),
      /Cannot change the super_admin role/,
    );
    assert.match(
      await database.expectSqlError("update users set revoked_at = now() where id = $1", [chief.id]),
      /Cannot change the super_admin role or revoked_at/,
    );
    // Les autres champs restent modifiables.
    await database.query("update users set name = 'Chef' where id = $1", [chief.id]);
  });

  test("contrainte de portée : un admin d'université sans université est refusé", async () => {
    assert.match(
      await database.expectSqlError("insert into users (email, role) values ('orphan@tablino.invalid', 'university_admin')"),
      /users_role_university_scope_check/,
    );
  });
});
