// Visibilité d'une université et inscription étudiante sur vrai PostgreSQL :
// publique sans code, privée avec code, retour en privé = codes révoqués,
// codes expirés, épuisés, d'une autre université, adresse déjà prise.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { startIntegrationDatabase, type IntegrationDatabase } from "./_pglite";
import { insertUniversity, insertUser, uniqueEmail } from "./_fixtures";

let database: IntegrationDatabase;
let visibility: typeof import("../src/university-visibility");
let registration: typeof import("../src/registration");
let codes: typeof import("../src/access-codes");
let db: typeof import("../src/client").db;
let schema: typeof import("../src/schema");
let orm: typeof import("drizzle-orm");

const PASSWORD = "Integration-Pass-2026!";

before(async () => {
  database = await startIntegrationDatabase();
  visibility = await import("../src/university-visibility");
  registration = await import("../src/registration");
  codes = await import("../src/access-codes");
  db = (await import("../src/client")).db;
  schema = await import("../src/schema");
  orm = await import("drizzle-orm");
});

after(async () => {
  await database.stop();
});

function student(email = uniqueEmail("student"), accessCode?: string) {
  return { firstName: "Awa", lastName: "Test", email, password: PASSWORD, accessCode };
}

async function setup(visibilityValue: "private" | "public" = "private") {
  const university = await insertUniversity({ visibility: visibilityValue });
  const admin = await insertUser({ role: "university_admin", universityId: university.id });
  return { university, admin };
}

async function usesOf(codeId: string) {
  const [row] = await db.select({ uses: schema.accessCodes.usesCount, revokedAt: schema.accessCodes.revokedAt })
    .from(schema.accessCodes).where(orm.eq(schema.accessCodes.id, codeId));
  return row;
}

describe("université privée", () => {
  test("sans code : refus ; avec un code valide : compte créé et usage compté", async () => {
    const { university } = await setup("private");
    assert.deepEqual(await registration.registerStudentWithCode(university.id, student()), { ok: false, reason: "invalid_code" });
    const code = await codes.createAccessCode(university.id, 2);
    assert.equal(code.ok, true);
    if (!code.ok) return;
    const created = await registration.registerStudentWithCode(university.id, student(undefined, code.code.toLowerCase()));
    assert.equal(created.ok, true);
    assert.equal((await usesOf(code.id)).uses, 1);
    if (!created.ok) return;
    const [user] = await db.select().from(schema.users).where(orm.eq(schema.users.id, created.userId));
    assert.equal(user.role, "student");
    assert.equal(user.universityId, university.id);
    assert.equal(user.accessCodeId, code.id);
  });

  test("code épuisé, expiré (24 h), révoqué ou d'une autre université : refus", async () => {
    const { university } = await setup("private");
    const other = await setup("private");
    const single = await codes.createAccessCode(university.id, 1);
    assert.equal(single.ok, true);
    if (!single.ok) return;
    assert.equal((await registration.registerStudentWithCode(university.id, student(undefined, single.code))).ok, true);
    assert.deepEqual(
      await registration.registerStudentWithCode(university.id, student(undefined, single.code)),
      { ok: false, reason: "invalid_code" },
    );

    const expiring = await codes.createAccessCode(university.id, 10);
    if (!expiring.ok) throw new Error("code");
    const in25h = new Date(Date.now() + 25 * 3600 * 1000);
    assert.deepEqual(
      await registration.registerStudentWithCode(university.id, student(undefined, expiring.code), undefined, in25h),
      { ok: false, reason: "invalid_code" },
    );

    assert.deepEqual(await codes.revokeAccessCode(university.id, expiring.id), { ok: true });
    assert.deepEqual(
      await registration.registerStudentWithCode(university.id, student(undefined, expiring.code)),
      { ok: false, reason: "invalid_code" },
    );

    const foreign = await codes.createAccessCode(other.university.id, 10);
    if (!foreign.ok) throw new Error("code");
    assert.deepEqual(
      await registration.registerStudentWithCode(university.id, student(undefined, foreign.code)),
      { ok: false, reason: "invalid_code" },
    );
    assert.equal((await usesOf(foreign.id)).uses, 0);
    // Une université ne peut pas révoquer le code d'une autre.
    assert.deepEqual(await codes.revokeAccessCode(university.id, foreign.id), { ok: false, reason: "not_found" });
  });

  test("contrainte réelle : usages jamais au-delà du maximum", async () => {
    const { university } = await setup("private");
    const code = await codes.createAccessCode(university.id, 1);
    if (!code.ok) throw new Error("code");
    // Client ponctuel : une erreur SQL coupe la connexion qui la reçoit.
    assert.match(
      await database.expectSqlError("update access_codes set uses_count = 2 where id = $1", [code.id]),
      /access_codes_uses_check/,
    );
  });
});

describe("passage en publique puis retour en privé", () => {
  test("publique : inscription sans code et aucun code consommé ; privé : codes révoqués", async () => {
    const { university, admin } = await setup("private");
    const code = await codes.createAccessCode(university.id, 50);
    if (!code.ok) throw new Error("code");

    assert.deepEqual(
      await visibility.setUniversityVisibility({ userId: admin.id, universityId: university.id, visibility: "public" }),
      { ok: true, visibility: "public", revokedCodes: 0 },
    );
    const open = await registration.registerStudentWithCode(university.id, student());
    assert.equal(open.ok, true);
    const withCode = await registration.registerStudentWithCode(university.id, student(undefined, code.code));
    assert.equal(withCode.ok, true);
    assert.equal((await usesOf(code.id)).uses, 0);

    const back = await visibility.setUniversityVisibility({ userId: admin.id, universityId: university.id, visibility: "private" });
    assert.deepEqual(back, { ok: true, visibility: "private", revokedCodes: 1 });
    assert.notEqual((await usesOf(code.id)).revokedAt, null);
    assert.deepEqual(
      await registration.registerStudentWithCode(university.id, student(undefined, code.code)),
      { ok: false, reason: "invalid_code" },
    );
    // Même valeur : rien ne change.
    assert.deepEqual(
      await visibility.setUniversityVisibility({ userId: admin.id, universityId: university.id, visibility: "private" }),
      { ok: true, visibility: "private", revokedCodes: 0 },
    );
  });

  test("seul l'admin actif de CETTE université, université active", async () => {
    const { university } = await setup("private");
    const other = await setup("private");
    const revokedAdmin = await insertUser({ role: "university_admin", universityId: university.id, revoked: true });
    const studentUser = await insertUser({ role: "student", universityId: university.id });
    const chief = await insertUser({ role: "super_admin_editor" });
    for (const userId of [other.admin.id, revokedAdmin.id, studentUser.id, chief.id]) {
      assert.deepEqual(
        await visibility.setUniversityVisibility({ userId, universityId: university.id, visibility: "public" }),
        { ok: false, reason: "not_authorized" },
      );
    }
    const pending = await insertUniversity({ status: "approved" });
    const pendingAdmin = await insertUser({ role: "university_admin", universityId: pending.id });
    assert.deepEqual(
      await visibility.setUniversityVisibility({ userId: pendingAdmin.id, universityId: pending.id, visibility: "public" }),
      { ok: false, reason: "not_active" },
    );
    const [row] = await db.select({ v: schema.universities.visibility }).from(schema.universities)
      .where(orm.eq(schema.universities.id, university.id));
    assert.equal(row.v, "private");
  });
});

describe("adresse e-mail", () => {
  test("adresse déjà prise (casse et espaces ignorés) : email_taken, aucun code consommé", async () => {
    const { university } = await setup("private");
    const code = await codes.createAccessCode(university.id, 5);
    if (!code.ok) throw new Error("code");
    const email = uniqueEmail("dup");
    assert.equal((await registration.registerStudentWithCode(university.id, student(email, code.code))).ok, true);
    assert.deepEqual(
      await registration.registerStudentWithCode(university.id, student(`  ${email.toUpperCase()} `, code.code)),
      { ok: false, reason: "email_taken" },
    );
    assert.equal((await usesOf(code.id)).uses, 1);
  });

  test("unicité réelle en base, insensible à la casse", async () => {
    const { university } = await setup("public");
    const email = uniqueEmail("unique");
    await insertUser({ role: "student", universityId: university.id, email });
    assert.match(
      await database.expectSqlError(
        "insert into users (email, role, university_id) values ($1, 'student', $2)",
        [email.toUpperCase(), university.id],
      ),
      /users_email_lower_unique/,
    );
  });
});
