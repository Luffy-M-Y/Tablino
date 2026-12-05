import assert from "node:assert/strict";
import test from "node:test";
import {
  confirmPayoutPhoneFromWhatsapp,
  createPayoutPhoneChallenge,
  createPayoutPhoneManualRequest,
  decidePayoutPhoneManualRequest,
  getPayoutPhoneManualStatus,
  isPayoutPhoneVerified,
  listPendingPayoutPhoneManualRequests,
  PAYOUT_PHONE_CODE_TTL_MS,
} from "../src/payout-phone-verification";
import * as schema from "../src/schema";

// Harnais en mémoire : les lignes sont rendues dans l'ordre des requêtes (PostgreSQL n'est pas
// exécuté : conditions where, verrous et index ne sont pas exercés ici).
function createMemoryDatabase({ selectedRows = [], updateRows = [] }: { selectedRows?: unknown[][]; updateRows?: unknown[][] } = {}) {
  const selects: Array<{ table?: unknown; lock?: string }> = [];
  const inserts: Array<{ table: unknown; values?: Record<string, unknown> }> = [];
  const updates: Array<{ table: unknown; values?: Record<string, unknown> }> = [];
  let transactions = 0;

  const select = () => {
    const record: { table?: unknown; lock?: string } = {};
    selects.push(record);
    const query = {
      from: (table: unknown) => {
        record.table = table;
        return query;
      },
      innerJoin: () => query,
      leftJoin: () => query,
      where: () => query,
      orderBy: () => query,
      for: (lock: string) => {
        record.lock = lock;
        return query;
      },
      limit: async () => selectedRows.shift() ?? [],
      then: (onFulfilled?: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) =>
        Promise.resolve(selectedRows.shift() ?? []).then(onFulfilled, onRejected),
    };
    return query;
  };
  const insert = (table: unknown) => ({
    values: async (values: Record<string, unknown>) => {
      inserts.push({ table, values });
    },
  });
  const update = (table: unknown) => {
    const record: { table: unknown; values?: Record<string, unknown> } = { table };
    updates.push(record);
    const chain = {
      set: (values: Record<string, unknown>) => {
        record.values = values;
        return chain;
      },
      where: () => chain,
      returning: async () => updateRows.shift() ?? [],
      then: (onFulfilled?: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) =>
        Promise.resolve(undefined).then(onFulfilled, onRejected),
    };
    return chain;
  };
  const tx = { select, insert, update };
  const database = {
    ...tx,
    transaction: async <T>(callback: (inner: typeof tx) => Promise<T>) => {
      transactions += 1;
      return callback(tx);
    },
  };
  return { database: database as never, selects, inserts, updates, transactions: () => transactions };
}

const HASH_A = "a".repeat(64);
const HASH_B = "b".repeat(64);
const NOW = new Date("2026-12-03T10:00:00.000Z");
const ADMIN = { role: "university_admin", universityId: "univ-1", revokedAt: null };
const input = { userId: "user-1", universityId: "univ-1", phoneHash: HASH_A, codeHash: HASH_B, now: NOW };

test("createPayoutPhoneChallenge : admin validé, université approved, sous la limite → code de 10 min", async () => {
  const fake = createMemoryDatabase({ selectedRows: [[ADMIN], [{ status: "approved" }], [{ total: 4 }]] });
  const result = await createPayoutPhoneChallenge(input, fake.database);
  assert.deepEqual(result, { ok: true, expiresAt: new Date(NOW.getTime() + PAYOUT_PHONE_CODE_TTL_MS) });
  assert.equal(fake.transactions(), 1);
  assert.equal(fake.selects[1]?.lock, "update");
  assert.equal(fake.inserts.length, 1);
  assert.equal(fake.inserts[0]?.table, schema.payoutPhoneVerifications);
  assert.deepEqual(fake.inserts[0]?.values, {
    universityId: "univ-1",
    phoneHash: HASH_A,
    codeHash: HASH_B,
    expiresAt: new Date(NOW.getTime() + PAYOUT_PHONE_CODE_TTL_MS),
    createdAt: NOW,
  });
});

test("createPayoutPhoneChallenge : refusé pour un compte révoqué, un autre rôle ou une autre université", async () => {
  for (const user of [
    { ...ADMIN, revokedAt: new Date("2026-12-01T00:00:00.000Z") },
    { ...ADMIN, role: "student" },
    { ...ADMIN, universityId: "univ-2" },
  ]) {
    const fake = createMemoryDatabase({ selectedRows: [[user]] });
    assert.deepEqual(await createPayoutPhoneChallenge(input, fake.database), { ok: false, reason: "not_authorized" });
    assert.equal(fake.inserts.length, 0);
  }
  const missing = createMemoryDatabase({ selectedRows: [[]] });
  assert.deepEqual(await createPayoutPhoneChallenge(input, missing.database), { ok: false, reason: "not_authorized" });
});

test("createPayoutPhoneChallenge : université active (activée avant la vérification) → code de 10 min", async () => {
  const fake = createMemoryDatabase({ selectedRows: [[ADMIN], [{ status: "active" }], [{ total: 0 }]] });
  assert.deepEqual(await createPayoutPhoneChallenge(input, fake.database), { ok: true, expiresAt: new Date(NOW.getTime() + PAYOUT_PHONE_CODE_TTL_MS) });
  assert.equal(fake.inserts.length, 1);
});

test("createPayoutPhoneChallenge : université pending ou absente → refus", async () => {
  for (const rows of [[{ status: "pending" }], [{ status: "inconnu" }], []]) {
    const fake = createMemoryDatabase({ selectedRows: [[ADMIN], rows] });
    assert.deepEqual(await createPayoutPhoneChallenge(input, fake.database), { ok: false, reason: "not_approved" });
    assert.equal(fake.inserts.length, 0);
  }
});

test("createPayoutPhoneChallenge : 5 demandes dans l'heure → rate_limited", async () => {
  const fake = createMemoryDatabase({ selectedRows: [[ADMIN], [{ status: "approved" }], [{ total: 5 }]] });
  assert.deepEqual(await createPayoutPhoneChallenge(input, fake.database), { ok: false, reason: "rate_limited" });
  assert.equal(fake.inserts.length, 0);
});

test("createPayoutPhoneChallenge : empreintes ou identifiants invalides → invalid_input sans requête", async () => {
  for (const bad of [
    { ...input, phoneHash: "court" },
    { ...input, codeHash: "Z".repeat(64) },
    { ...input, userId: "" },
    { ...input, universityId: "" },
  ]) {
    const fake = createMemoryDatabase();
    assert.deepEqual(await createPayoutPhoneChallenge(bad, fake.database), { ok: false, reason: "invalid_input" });
    assert.equal(fake.selects.length, 0);
  }
});

test("confirmPayoutPhoneFromWhatsapp : marque la vérification et renvoie le nombre validé", async () => {
  const fake = createMemoryDatabase({ updateRows: [[{ id: "v-1" }]] });
  assert.equal(await confirmPayoutPhoneFromWhatsapp({ phoneHash: HASH_A, codeHash: HASH_B, now: NOW }, fake.database), 1);
  assert.equal(fake.updates[0]?.table, schema.payoutPhoneVerifications);
  assert.deepEqual(fake.updates[0]?.values, { verifiedAt: NOW });

  const none = createMemoryDatabase({ updateRows: [[]] });
  assert.equal(await confirmPayoutPhoneFromWhatsapp({ phoneHash: HASH_A, codeHash: HASH_B, now: NOW }, none.database), 0);

  const bad = createMemoryDatabase();
  assert.equal(await confirmPayoutPhoneFromWhatsapp({ phoneHash: "x", codeHash: HASH_B }, bad.database), 0);
  assert.equal(bad.updates.length, 0);
});

test("isPayoutPhoneVerified : vrai si le siège a validé le numéro (secours sans WhatsApp)", async () => {
  const fake = createMemoryDatabase({ selectedRows: [[], [{ id: "m-1" }]] });
  assert.equal(await isPayoutPhoneVerified({ universityId: "univ-1", phoneHash: HASH_A }, fake.database), true);
  assert.equal(fake.selects[1]?.table, schema.payoutPhoneManualRequests);
});

test("isPayoutPhoneVerified : vrai seulement si une vérification existe", async () => {
  const yes = createMemoryDatabase({ selectedRows: [[{ id: "v-1" }]] });
  assert.equal(await isPayoutPhoneVerified({ universityId: "univ-1", phoneHash: HASH_A }, yes.database), true);
  const no = createMemoryDatabase({ selectedRows: [[]] });
  assert.equal(await isPayoutPhoneVerified({ universityId: "univ-1", phoneHash: HASH_A }, no.database), false);
  const bad = createMemoryDatabase();
  assert.equal(await isPayoutPhoneVerified({ universityId: "", phoneHash: HASH_A }, bad.database), false);
  assert.equal(bad.selects.length, 0);
});

const manualInput = { userId: "user-1", universityId: "univ-1", phoneHash: HASH_A, phoneEncrypted: "v1:iv:tag:c", now: NOW };

test("createPayoutPhoneManualRequest : admin validé, université approved, aucune demande ouverte → demande créée", async () => {
  const fake = createMemoryDatabase({ selectedRows: [[ADMIN], [{ status: "approved", name: "Université U", acronym: "UU" }], []] });
  assert.deepEqual(
    await createPayoutPhoneManualRequest(manualInput, fake.database),
    { ok: true, created: true, university: { name: "Université U", acronym: "UU" } },
  );
  assert.equal(fake.transactions(), 1);
  assert.equal(fake.selects[1]?.lock, "update");
  assert.equal(fake.inserts[0]?.table, schema.payoutPhoneManualRequests);
  assert.deepEqual(fake.inserts[0]?.values, {
    universityId: "univ-1",
    phoneHash: HASH_A,
    phoneEncrypted: "v1:iv:tag:c",
    status: "pending",
    requestedBy: "user-1",
    createdAt: NOW,
  });
});

test("createPayoutPhoneManualRequest : une seule demande ouverte (même numéro → rien de nouveau, autre → refus)", async () => {
  const same = createMemoryDatabase({ selectedRows: [[ADMIN], [{ status: "approved" }], [{ phoneHash: HASH_A }]] });
  assert.deepEqual(await createPayoutPhoneManualRequest(manualInput, same.database), { ok: true, created: false });
  assert.equal(same.inserts.length, 0);
  const other = createMemoryDatabase({ selectedRows: [[ADMIN], [{ status: "approved" }], [{ phoneHash: HASH_B }]] });
  assert.deepEqual(await createPayoutPhoneManualRequest(manualInput, other.database), { ok: false, reason: "already_pending" });
  assert.equal(other.inserts.length, 0);
});

test("createPayoutPhoneManualRequest : université active (activée avant la vérification) → demande créée", async () => {
  const fake = createMemoryDatabase({ selectedRows: [[ADMIN], [{ status: "active", name: "Université U", acronym: "UU" }], []] });
  assert.deepEqual(
    await createPayoutPhoneManualRequest(manualInput, fake.database),
    { ok: true, created: true, university: { name: "Université U", acronym: "UU" } },
  );
  assert.equal(fake.inserts.length, 1);
});

test("createPayoutPhoneManualRequest : refus pour compte révoqué, autre rôle, autre université, université pending, entrée invalide", async () => {
  for (const user of [
    { ...ADMIN, revokedAt: new Date("2026-12-01T00:00:00.000Z") },
    { ...ADMIN, role: "super_admin" },
    { ...ADMIN, universityId: "univ-2" },
  ]) {
    const fake = createMemoryDatabase({ selectedRows: [[user]] });
    assert.deepEqual(await createPayoutPhoneManualRequest(manualInput, fake.database), { ok: false, reason: "not_authorized" });
    assert.equal(fake.inserts.length, 0);
  }
  for (const status of ["pending", "inconnu"]) {
    const fake = createMemoryDatabase({ selectedRows: [[ADMIN], [{ status }]] });
    assert.deepEqual(await createPayoutPhoneManualRequest(manualInput, fake.database), { ok: false, reason: "not_approved" });
    assert.equal(fake.inserts.length, 0);
  }
  for (const bad of [{ ...manualInput, phoneHash: "x" }, { ...manualInput, phoneEncrypted: "" }, { ...manualInput, userId: "" }]) {
    const fake = createMemoryDatabase();
    assert.deepEqual(await createPayoutPhoneManualRequest(bad, fake.database), { ok: false, reason: "invalid_input" });
    assert.equal(fake.selects.length, 0);
  }
});

test("getPayoutPhoneManualStatus : dernière décision du numéro, null sinon", async () => {
  for (const status of ["pending", "approved", "rejected"] as const) {
    const fake = createMemoryDatabase({ selectedRows: [[{ status }]] });
    assert.equal(await getPayoutPhoneManualStatus({ universityId: "univ-1", phoneHash: HASH_A }, fake.database), status);
  }
  const none = createMemoryDatabase({ selectedRows: [[]] });
  assert.equal(await getPayoutPhoneManualStatus({ universityId: "univ-1", phoneHash: HASH_A }, none.database), null);
  const odd = createMemoryDatabase({ selectedRows: [[{ status: "autre" }]] });
  assert.equal(await getPayoutPhoneManualStatus({ universityId: "univ-1", phoneHash: HASH_A }, odd.database), null);
  const bad = createMemoryDatabase();
  assert.equal(await getPayoutPhoneManualStatus({ universityId: "univ-1", phoneHash: "x" }, bad.database), null);
  assert.equal(bad.selects.length, 0);
});

test("listPendingPayoutPhoneManualRequests : lit la table des demandes", async () => {
  const row = { id: "m-1", universityId: "univ-1", universityName: "U", universityAcronym: null, phoneEncrypted: "v1", requesterName: null, requesterEmail: "a@b.c", createdAt: NOW };
  const fake = createMemoryDatabase({ selectedRows: [[row]] });
  assert.deepEqual(await listPendingPayoutPhoneManualRequests(fake.database), [row]);
  assert.equal(fake.selects[0]?.table, schema.payoutPhoneManualRequests);
});

const SUPER = { role: "super_admin", revokedAt: null };
const decideInput = { actorId: "chef", requestId: "m-1", decision: "approved" as const, now: NOW };
const PENDING_REQUEST = { status: "pending", universityId: "univ-1", requestedBy: "user-1" };

test("decidePayoutPhoneManualRequest : validation par le super admin → numéro vérifié, e-mail au demandeur", async () => {
  const fake = createMemoryDatabase({
    selectedRows: [[SUPER], [PENDING_REQUEST], [{ name: "Université U", status: "approved" }], [{ email: "admin@u.bf", role: "university_admin", universityId: "univ-1", revokedAt: null }]],
  });
  assert.deepEqual(await decidePayoutPhoneManualRequest(decideInput, fake.database), { ok: true, universityName: "Université U", notifyEmail: "admin@u.bf" });
  assert.equal(fake.selects[1]?.lock, "update");
  assert.equal(fake.updates[0]?.table, schema.payoutPhoneManualRequests);
  assert.deepEqual(fake.updates[0]?.values, { status: "approved", decidedBy: "chef", decidedAt: NOW });
});

test("decidePayoutPhoneManualRequest : refus → aucun e-mail ; demandeur révoqué ou parti → aucun e-mail", async () => {
  const rejected = createMemoryDatabase({ selectedRows: [[SUPER], [PENDING_REQUEST], [{ name: "U", status: "approved" }]] });
  assert.deepEqual(
    await decidePayoutPhoneManualRequest({ ...decideInput, decision: "rejected" }, rejected.database),
    { ok: true, universityName: "U", notifyEmail: null },
  );
  assert.deepEqual(rejected.updates[0]?.values, { status: "rejected", decidedBy: "chef", decidedAt: NOW });
  for (const requester of [
    { email: "a@u.bf", role: "university_admin", universityId: "univ-1", revokedAt: NOW },
    { email: "a@u.bf", role: "university_admin", universityId: "univ-2", revokedAt: null },
  ]) {
    const fake = createMemoryDatabase({ selectedRows: [[SUPER], [PENDING_REQUEST], [{ name: "U", status: "approved" }], [requester]] });
    assert.deepEqual(await decidePayoutPhoneManualRequest(decideInput, fake.database), { ok: true, universityName: "U", notifyEmail: null });
  }
});

test("decidePayoutPhoneManualRequest : université active → numéro vérifié", async () => {
  const fake = createMemoryDatabase({
    selectedRows: [[SUPER], [PENDING_REQUEST], [{ name: "Université U", status: "active" }], [{ email: "admin@u.bf", role: "university_admin", universityId: "univ-1", revokedAt: null }]],
  });
  assert.deepEqual(await decidePayoutPhoneManualRequest(decideInput, fake.database), { ok: true, universityName: "Université U", notifyEmail: "admin@u.bf" });
  assert.deepEqual(fake.updates[0]?.values, { status: "approved", decidedBy: "chef", decidedAt: NOW });
});

test("decidePayoutPhoneManualRequest : refus hors super admin, demande absente ou déjà décidée, université pending", async () => {
  for (const actor of [{ role: "super_admin_editor", revokedAt: null }, { role: "super_admin", revokedAt: NOW }]) {
    const fake = createMemoryDatabase({ selectedRows: [[actor]] });
    assert.deepEqual(await decidePayoutPhoneManualRequest(decideInput, fake.database), { ok: false, reason: "not_authorized" });
    assert.equal(fake.updates.length, 0);
  }
  const missing = createMemoryDatabase({ selectedRows: [[SUPER], []] });
  assert.deepEqual(await decidePayoutPhoneManualRequest(decideInput, missing.database), { ok: false, reason: "not_found" });
  const decided = createMemoryDatabase({ selectedRows: [[SUPER], [{ ...PENDING_REQUEST, status: "approved" }]] });
  assert.deepEqual(await decidePayoutPhoneManualRequest(decideInput, decided.database), { ok: false, reason: "already_decided" });
  assert.equal(decided.updates.length, 0);
  const pending = createMemoryDatabase({ selectedRows: [[SUPER], [PENDING_REQUEST], [{ name: "U", status: "pending" }]] });
  assert.deepEqual(await decidePayoutPhoneManualRequest(decideInput, pending.database), { ok: false, reason: "not_approved" });
  assert.equal(pending.updates.length, 0);
  const gone = createMemoryDatabase({ selectedRows: [[SUPER], [PENDING_REQUEST], []] });
  assert.deepEqual(await decidePayoutPhoneManualRequest(decideInput, gone.database), { ok: false, reason: "not_approved" });
  assert.equal(gone.updates.length, 0);
  const bad = createMemoryDatabase();
  assert.deepEqual(
    await decidePayoutPhoneManualRequest({ ...decideInput, decision: "autre" as never }, bad.database),
    { ok: false, reason: "invalid_input" },
  );
  assert.equal(bad.selects.length, 0);
});
