// Invitations admin sur vrai PostgreSQL : droits, compte existant, remplacement,
// quota de 10 par heure, code de confirmation (essais, usage unique, expiration).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { startIntegrationDatabase, type IntegrationDatabase } from "./_pglite";
import { insertUser, uniqueEmail } from "./_fixtures";

let database: IntegrationDatabase;
let inv: typeof import("../src/admin-invitation");
let otp: typeof import("../src/admin-invitation-otp");
let db: typeof import("../src/client").db;
let schema: typeof import("../src/schema");
let orm: typeof import("drizzle-orm");
let chief: { id: string; email: string };
let editor: { id: string; email: string };
let lector: { id: string; email: string };
let revokedEditor: { id: string; email: string };

const PASSWORD = "Integration-Pass-2026!";

before(async () => {
  database = await startIntegrationDatabase();
  inv = await import("../src/admin-invitation");
  otp = await import("../src/admin-invitation-otp");
  db = (await import("../src/client")).db;
  schema = await import("../src/schema");
  orm = await import("drizzle-orm");
  chief = await insertUser({ role: "super_admin" });
  editor = await insertUser({ role: "super_admin_editor" });
  lector = await insertUser({ role: "super_admin_lector" });
  revokedEditor = await insertUser({ role: "super_admin_editor", revoked: true });
});

after(async () => {
  await database.stop();
});

async function invitationRows(email: string) {
  return db
    .select({ id: schema.adminInvitations.id, revokedAt: schema.adminInvitations.revokedAt })
    .from(schema.adminInvitations)
    .where(orm.eq(schema.adminInvitations.email, email));
}

describe("droits d'invitation", () => {
  test("le chef invite un éditeur : invitation et journal écrits", async () => {
    const email = uniqueEmail("new-editor");
    const result = await inv.createAdminInvitation(email.toUpperCase(), chief.id, "super_admin_editor", "203.0.113.5");
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.email, email);
    assert.equal(result.role, "super_admin_editor");
    const audits = await db.select().from(schema.adminInvitationAudit)
      .where(orm.eq(schema.adminInvitationAudit.id, result.auditId));
    assert.equal(audits.length, 1);
    assert.equal(audits[0].inviterEmail, chief.email);
    assert.equal(audits[0].clientIp, "203.0.113.5");
    // Le jeton n'est jamais stocké en clair.
    const [row] = await db.select({ tokenHash: schema.adminInvitations.tokenHash })
      .from(schema.adminInvitations).where(orm.eq(schema.adminInvitations.id, result.invitationId));
    assert.notEqual(row.tokenHash, result.token);
    assert.equal(row.tokenHash, inv.hashAdminInvitationToken(result.token));
  });

  test("un éditeur invite un lecteur, mais jamais un éditeur", async () => {
    const ok = await inv.createAdminInvitation(uniqueEmail("lector"), editor.id, "super_admin_lector", null);
    assert.equal(ok.ok, true);
    const refused = await inv.createAdminInvitation(uniqueEmail("editor"), editor.id, "super_admin_editor", null);
    assert.deepEqual(refused, { ok: false, reason: "inviter_not_allowed" });
  });

  test("un lecteur, un éditeur révoqué ou un inconnu ne peuvent inviter personne", async () => {
    for (const inviterId of [lector.id, revokedEditor.id, "00000000-0000-4000-8000-000000000000"]) {
      const result = await inv.createAdminInvitation(uniqueEmail("x"), inviterId, "super_admin_lector", null);
      assert.deepEqual(result, { ok: false, reason: "inviter_not_allowed" });
    }
  });

  test("rôle étudiant, admin d'université ou chef : refusés avant toute écriture", async () => {
    for (const role of ["student", "university_admin", "super_admin", ""]) {
      const result = await inv.createAdminInvitation(uniqueEmail("x"), chief.id, role, null);
      assert.deepEqual(result, { ok: false, reason: "invalid_role" });
    }
    assert.deepEqual(
      await inv.createAdminInvitation("pas-une-adresse", chief.id, "super_admin_lector", null),
      { ok: false, reason: "invalid_email" },
    );
  });

  test("adresse d'un compte existant (casse ignorée) : account_exists", async () => {
    const result = await inv.createAdminInvitation(lector.email.toUpperCase(), chief.id, "super_admin_lector", null);
    assert.deepEqual(result, { ok: false, reason: "account_exists" });
  });

  test("une nouvelle invitation révoque la précédente non consommée", async () => {
    const email = uniqueEmail("twice");
    const first = await inv.createAdminInvitation(email, chief.id, "super_admin_lector", null);
    const second = await inv.createAdminInvitation(email, chief.id, "super_admin_lector", null);
    assert.equal(first.ok && second.ok, true);
    const rows = await invitationRows(email);
    assert.equal(rows.length, 2);
    assert.equal(rows.filter((row) => row.revokedAt === null).length, 1);
  });
});

describe("quota de 10 invitations par heure", () => {
  test("la 11e invitation de l'heure est refusée ; les plus anciennes ne comptent pas", async () => {
    const inviter = await insertUser({ role: "super_admin_editor" });
    // 10 invitations de plus d'une heure : hors fenêtre.
    const old = new Date(Date.now() - 61 * 60 * 1000);
    await db.insert(schema.adminInvitationAudit).values(Array.from({ length: 10 }, () => ({
      invitedByUserId: inviter.id,
      inviterEmail: inviter.email,
      invitedEmail: uniqueEmail("old"),
      role: "super_admin_lector" as const,
      createdAt: old,
      expiresAt: new Date(Date.now() + 365 * 24 * 3600 * 1000),
    })));
    for (let index = 0; index < 10; index += 1) {
      const result = await inv.createAdminInvitation(uniqueEmail("quota"), inviter.id, "super_admin_lector", null);
      assert.equal(result.ok, true, `invitation ${index + 1}`);
    }
    const eleventh = await inv.createAdminInvitation(uniqueEmail("quota"), inviter.id, "super_admin_lector", null);
    assert.deepEqual(eleventh, { ok: false, reason: "quota_exceeded" });
    // Le quota est propre à chaque inviteur.
    const other = await inv.createAdminInvitation(uniqueEmail("quota"), chief.id, "super_admin_lector", null);
    assert.equal(other.ok, true);
  });
});

describe("code de confirmation", () => {
  async function freshInvitation() {
    const email = uniqueEmail("accept");
    const created = await inv.createAdminInvitation(email, chief.id, "super_admin_lector", null);
    assert.equal(created.ok, true);
    if (!created.ok) throw new Error("invitation");
    return { email, token: created.token };
  }

  test("parcours complet : code, compte lecteur créé, invitation consommée une seule fois", async () => {
    const { email, token } = await freshInvitation();
    const started = await otp.startAdminInvitationAcceptance(token, PASSWORD, PASSWORD);
    assert.equal(started.ok, true);
    if (!started.ok) return;
    assert.match(started.code, /^\d{6}$/);
    const consumed = await otp.consumeAdminInvitationCode(token, started.code);
    assert.deepEqual(consumed, { ok: true, role: "super_admin_lector" });
    const [user] = await db.select().from(schema.users).where(orm.eq(schema.users.email, email));
    assert.equal(user.role, "super_admin_lector");
    assert.equal(user.universityId, null);
    assert.notEqual(user.passwordHash, PASSWORD);
    // Rejeu du même code : refusé.
    assert.deepEqual(
      await otp.consumeAdminInvitationCode(token, started.code),
      { ok: false, reason: "invitation_unavailable" },
    );
  });

  test("5 mauvais codes bloquent le code, même le bon ensuite", async () => {
    const { token } = await freshInvitation();
    const started = await otp.startAdminInvitationAcceptance(token, PASSWORD, PASSWORD);
    assert.equal(started.ok, true);
    if (!started.ok) return;
    const wrong = started.code === "000000" ? "111111" : "000000";
    for (let index = 0; index < 5; index += 1) {
      assert.deepEqual(await otp.consumeAdminInvitationCode(token, wrong), { ok: false, reason: "invalid_code" });
    }
    assert.deepEqual(
      await otp.consumeAdminInvitationCode(token, started.code),
      { ok: false, reason: "code_unavailable" },
    );
  });

  test("code expiré après 10 minutes ; renvoi refusé avant 60 s", async () => {
    const { token } = await freshInvitation();
    const start = new Date();
    const started = await otp.startAdminInvitationAcceptance(token, PASSWORD, PASSWORD, start);
    assert.equal(started.ok, true);
    if (!started.ok) return;
    assert.deepEqual(
      await otp.resendAdminInvitationCode(token, new Date(start.getTime() + 30_000)),
      { ok: false, reason: "too_soon" },
    );
    const late = new Date(start.getTime() + 11 * 60 * 1000);
    assert.deepEqual(
      await otp.consumeAdminInvitationCode(token, started.code, late),
      { ok: false, reason: "code_unavailable" },
    );
  });

  test("invitation révoquée ou expirée (48 h) : plus de code", async () => {
    const revoked = await freshInvitation();
    await db.update(schema.adminInvitations).set({ revokedAt: new Date() })
      .where(orm.eq(schema.adminInvitations.email, revoked.email));
    assert.deepEqual(
      await otp.startAdminInvitationAcceptance(revoked.token, PASSWORD, PASSWORD),
      { ok: false, reason: "invitation_unavailable" },
    );
    const expired = await freshInvitation();
    const in49h = new Date(Date.now() + 49 * 3600 * 1000);
    assert.deepEqual(
      await otp.startAdminInvitationAcceptance(expired.token, PASSWORD, PASSWORD, in49h),
      { ok: false, reason: "invitation_unavailable" },
    );
  });

  test("jeton forgé ou mot de passe faible : refus", async () => {
    const forged = Buffer.alloc(32, 7).toString("base64url");
    assert.deepEqual(
      await otp.startAdminInvitationAcceptance(forged, PASSWORD, PASSWORD),
      { ok: false, reason: "invitation_unavailable" },
    );
    const { token } = await freshInvitation();
    assert.deepEqual(
      await otp.startAdminInvitationAcceptance(token, "court", "court"),
      { ok: false, reason: "invalid_password" },
    );
    assert.deepEqual(
      await otp.startAdminInvitationAcceptance(token, PASSWORD, PASSWORD + "x"),
      { ok: false, reason: "password_mismatch" },
    );
  });
});
