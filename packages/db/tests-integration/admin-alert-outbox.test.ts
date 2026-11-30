// Alertes e-mail des invitations et révocations sur vrai PostgreSQL :
// destinataires, envoi, échec d'envoi (Brevo en panne), relances, abandon, purge.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { startIntegrationDatabase, type IntegrationDatabase } from "./_pglite";
import { insertUniversity, insertUser, uniqueEmail } from "./_fixtures";

let database: IntegrationDatabase;
let inv: typeof import("../src/admin-invitation");
let outbox: typeof import("../src/admin-invitation-outbox");
let revocationOutbox: typeof import("../src/admin-revocation-outbox");
let db: typeof import("../src/client").db;
let schema: typeof import("../src/schema");
let orm: typeof import("drizzle-orm");
let chief: { id: string; email: string };
let editor: { id: string; email: string };

const MINUTE = 60 * 1000;

// Erreur identique à celle de @tablino/email quand Brevo répond 500.
function brevoDown(): never {
  throw Object.assign(new Error("Échec de l'envoi de l'email."), { status: 500 });
}

before(async () => {
  database = await startIntegrationDatabase();
  inv = await import("../src/admin-invitation");
  outbox = await import("../src/admin-invitation-outbox");
  revocationOutbox = await import("../src/admin-revocation-outbox");
  db = (await import("../src/client")).db;
  schema = await import("../src/schema");
  orm = await import("drizzle-orm");
  chief = await insertUser({ role: "super_admin" });
  editor = await insertUser({ role: "super_admin_editor" });
  await insertUser({ role: "super_admin_editor", revoked: true });
  await insertUser({ role: "super_admin_lector" });
  await insertUser({ role: "student", universityId: (await insertUniversity()).id });
});

after(async () => {
  await database.stop();
});

beforeEach(async () => {
  await db.delete(schema.adminInvitationAlertOutbox);
  await db.delete(schema.adminRevocationAlertOutbox);
});

async function inviteAndEnqueue(now = new Date()) {
  const created = await inv.createAdminInvitation(uniqueEmail("alert"), chief.id, "super_admin_lector", null);
  assert.equal(created.ok, true);
  if (!created.ok) throw new Error("invitation");
  const queued = await outbox.enqueueAdminInvitationAlerts(created.auditId, now);
  return { created, queued };
}

async function alertRows() {
  return db.select().from(schema.adminInvitationAlertOutbox);
}

describe("file des alertes d'invitation", () => {
  test("seuls le chef et les éditeurs actifs sont prévenus (ni révoqué, ni lecteur, ni étudiant)", async () => {
    const { queued } = await inviteAndEnqueue();
    assert.equal(queued, 2);
    const recipients = (await alertRows()).map((row) => row.recipientEmail).sort();
    assert.deepEqual(recipients, [chief.email, editor.email].sort());
  });

  test("double mise en file du même journal : aucun doublon", async () => {
    const { created } = await inviteAndEnqueue();
    assert.equal(await outbox.enqueueAdminInvitationAlerts(created.auditId), 0);
    assert.equal((await alertRows()).length, 2);
  });

  test("envoi réussi : statut sent, contenu transmis à l'expéditeur", async () => {
    const { created } = await inviteAndEnqueue();
    const sent: Array<{ recipientEmail: string; invitedEmail: string; role: string }> = [];
    const result = await outbox.processAdminInvitationAlertOutbox(async (alert) => { sent.push(alert); });
    assert.deepEqual(result, { processed: 2, sent: 2, retried: 0, failed: 0 });
    assert.ok(sent.every((alert) => alert.invitedEmail === created.email && alert.role === "super_admin_lector"));
    assert.ok((await alertRows()).every((row) => row.status === "sent" && row.sentAt !== null));
    // Plus rien à envoyer au passage suivant.
    assert.deepEqual(
      await outbox.processAdminInvitationAlertOutbox(async () => {}),
      { processed: 0, sent: 0, retried: 0, failed: 0 },
    );
  });

  test("Brevo en panne : relance à +20 min puis +40 min, abandon après 3 essais", async () => {
    const t0 = new Date();
    await inviteAndEnqueue(t0);

    const first = await outbox.processAdminInvitationAlertOutbox(brevoDown, t0);
    assert.deepEqual(first, { processed: 2, sent: 0, retried: 2, failed: 0 });
    let rows = await alertRows();
    assert.ok(rows.every((row) => row.status === "pending" && row.attempts === 1));
    assert.ok(rows.every((row) => row.nextAttemptAt.getTime() === t0.getTime() + 20 * MINUTE));

    // Avant l'échéance : rien n'est retenté.
    const early = await outbox.processAdminInvitationAlertOutbox(brevoDown, new Date(t0.getTime() + 19 * MINUTE));
    assert.equal(early.processed, 0);

    const t1 = new Date(t0.getTime() + 20 * MINUTE);
    assert.equal((await outbox.processAdminInvitationAlertOutbox(brevoDown, t1)).retried, 2);
    rows = await alertRows();
    assert.ok(rows.every((row) => row.attempts === 2 && row.nextAttemptAt.getTime() === t1.getTime() + 40 * MINUTE));

    const t2 = new Date(t1.getTime() + 40 * MINUTE);
    const last = await outbox.processAdminInvitationAlertOutbox(brevoDown, t2);
    assert.deepEqual(last, { processed: 2, sent: 0, retried: 0, failed: 2 });
    assert.ok((await alertRows()).every((row) => row.status === "failed" && row.attempts === 3));

    // Abandonnée : jamais renvoyée, même plus tard.
    const later = await outbox.processAdminInvitationAlertOutbox(async () => {}, new Date(t2.getTime() + 24 * 60 * MINUTE));
    assert.equal(later.processed, 0);
  });

  test("panne puis retour de Brevo : l'alerte part au 2e essai", async () => {
    const t0 = new Date();
    await inviteAndEnqueue(t0);
    await outbox.processAdminInvitationAlertOutbox(brevoDown, t0);
    const result = await outbox.processAdminInvitationAlertOutbox(async () => {}, new Date(t0.getTime() + 20 * MINUTE));
    assert.deepEqual(result, { processed: 2, sent: 2, retried: 0, failed: 0 });
  });

  test("envoi coupé en plein vol (réservation non terminée) : repris après le bail de 10 min", async () => {
    const t0 = new Date();
    await inviteAndEnqueue(t0);
    // Simule un processus arrêté après la réservation : statut processing, essai 1.
    await db.update(schema.adminInvitationAlertOutbox).set({
      status: "processing",
      attempts: 1,
      nextAttemptAt: new Date(t0.getTime() + 10 * MINUTE),
    });
    assert.equal((await outbox.processAdminInvitationAlertOutbox(async () => {}, t0)).processed, 0);
    const resumed = await outbox.processAdminInvitationAlertOutbox(async () => {}, new Date(t0.getTime() + 10 * MINUTE));
    assert.deepEqual(resumed, { processed: 2, sent: 2, retried: 0, failed: 0 });
  });

  test("alertes et journaux expirés (90 jours) : purgés, jamais envoyés", async () => {
    const { created } = await inviteAndEnqueue();
    const in91Days = new Date(Date.now() + 91 * 24 * 60 * MINUTE);
    let calls = 0;
    const result = await outbox.processAdminInvitationAlertOutbox(async () => { calls += 1; }, in91Days);
    assert.equal(calls, 0);
    assert.equal(result.processed, 0);
    assert.equal((await alertRows()).length, 0);
    // Le journal d'invitation (12 mois) est gardé.
    const audits = await db.select().from(schema.adminInvitationAudit)
      .where(orm.eq(schema.adminInvitationAudit.id, created.auditId));
    assert.equal(audits.length, 1);
  });
});

describe("file des alertes de révocation", () => {
  test("révocation : alerte aux admins actifs, panne Brevo relancée puis envoyée", async () => {
    const target = await insertUser({ role: "super_admin_lector" });
    const t0 = new Date();
    const [audit] = await db.insert(schema.adminRevocationAudit).values({
      revokedUserId: target.id,
      revokedByUserId: chief.id,
      revokedEmail: target.email,
      revokerEmail: chief.email,
      revokedRole: "super_admin_lector",
      revokerRole: "super_admin",
      createdAt: t0,
      expiresAt: new Date(t0.getTime() + 365 * 24 * 60 * MINUTE),
    }).returning({ id: schema.adminRevocationAudit.id });
    assert.equal(await revocationOutbox.enqueueAdminRevocationAlerts(audit.id, t0), 2);
    const failed = await revocationOutbox.processAdminRevocationAlertOutbox(brevoDown, t0);
    assert.equal(failed.retried, 2);
    const later = new Date(t0.getTime() + 60 * MINUTE);
    const sent: string[] = [];
    const ok = await revocationOutbox.processAdminRevocationAlertOutbox(async (alert) => { sent.push(alert.revokedEmail); }, later);
    assert.equal(ok.sent, 2);
    assert.deepEqual(sent, [target.email, target.email]);
  });
});

describe("flux complet d'invitation (code de l'admin) avec Brevo en panne", () => {
  test("invitation créée quand même, échec signalé, alertes mises en file puis relancées", async () => {
    // Fonction pure de l'admin, branchée sur les vraies fonctions db.
    const flowPath = "../../../apps/admin/src/lib/admin-invitation-flow.mjs";
    const { runAdminInvitationFlow } = (await import(flowPath)) as {
      runAdminInvitationFlow: (input: Record<string, unknown>) => Promise<Record<string, unknown>>;
    };
    const email = uniqueEmail("flow");
    const errors: string[] = [];
    const originalError = console.error;
    console.error = (line: unknown) => { errors.push(String(line)); };
    let result: Record<string, unknown>;
    try {
      result = await runAdminInvitationFlow({
        email,
        invitedByUserId: chief.id,
        role: "super_admin_lector",
        clientIp: null,
        rootDomain: "localhost:3001",
        secure: false,
        createInvitation: inv.createAdminInvitation,
        sendEmail: async () => brevoDown(),
        enqueueAlerts: (auditId: string) => outbox.enqueueAdminInvitationAlerts(auditId),
        processAlerts: () => outbox.processAdminInvitationAlertOutbox(brevoDown),
      });
    } finally {
      console.error = originalError;
    }
    assert.equal(result.ok, true);
    assert.equal(result.emailSent, false);
    assert.equal(result.sendError, "email_failed");
    const invitations = await db.select().from(schema.adminInvitations)
      .where(orm.eq(schema.adminInvitations.email, email));
    assert.equal(invitations.length, 1);
    assert.ok((await alertRows()).every((row) => row.status === "pending" && row.attempts === 1));
    // Journaux : codes seuls, jamais l'adresse ni le jeton.
    assert.deepEqual(errors.map((line) => JSON.parse(line).code).sort(), [
      "admin_invitation_alert_delivery_failed",
      "admin_invitation_email_failed",
    ]);
    assert.ok(errors.every((line) => !line.includes(email) && !line.includes("@")));
  });
});
