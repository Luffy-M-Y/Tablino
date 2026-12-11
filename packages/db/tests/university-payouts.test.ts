import assert from "node:assert/strict";
import test from "node:test";
import {
  getUniversityPayoutBalance,
  getUniversityPayoutNumberEncrypted,
  listUniversityPayoutOverview,
  listUniversityPayouts,
  recordUniversityPayout,
  UNIVERSITY_PAYOUT_MAX_XOF,
} from "../src/university-payouts";
import * as schema from "../src/schema";

// Harnais en mémoire : les lignes sont rendues dans l'ordre des requêtes (PostgreSQL n'est pas
// exécuté : conditions where, sommes, verrous, check et index unique ne sont pas exercés ici).
function createMemoryDatabase({
  selectedRows = [],
  insertedRows = [],
  insertError,
}: { selectedRows?: unknown[][]; insertedRows?: unknown[][]; insertError?: unknown } = {}) {
  const selects: Array<{ table?: unknown; lock?: string }> = [];
  const inserts: Array<{ table: unknown; values?: Record<string, unknown> }> = [];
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
      where: () => query,
      groupBy: () => query,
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
    values: (values: Record<string, unknown>) => {
      inserts.push({ table, values });
      return {
        returning: async () => {
          if (insertError !== undefined) throw insertError;
          return insertedRows.shift() ?? [];
        },
      };
    },
  });
  const tx = { select, insert };
  const database = {
    ...tx,
    transaction: async <T>(callback: (inner: typeof tx) => Promise<T>) => {
      transactions += 1;
      return callback(tx);
    },
  };
  return { database: database as never, selects, inserts, transactions: () => transactions };
}

const HASH = "c".repeat(64);
const NOW = new Date("2026-12-05T12:00:00.000Z");
const TRANSFERRED_AT = new Date("2026-12-05T11:30:00.000Z");
const CHIEF = { role: "super_admin", revokedAt: null };
const input = {
  actorId: "chief-1",
  universityId: "univ-1",
  amountXof: 3000,
  operatorReference: "  MP241205.1130.A12345  ",
  transferredAt: TRANSFERRED_AT,
  phoneHash: HASH,
  now: NOW,
};

// Lignes d'un enregistrement accepté, dans l'ordre des requêtes.
function acceptedRows({ earned = "5000", paid = "1000" }: { earned?: string; paid?: string } = {}) {
  return [
    [CHIEF],
    [{ id: "univ-1" }],
    [{ operator: "Orange Money" }],
    [{ id: "verif-1" }],
    [],
    [{ total: earned }],
    [{ total: paid }],
  ];
}

test("recordUniversityPayout : super admin, numéro vérifié, sous le solde → versement enregistré", async () => {
  const fake = createMemoryDatabase({ selectedRows: acceptedRows(), insertedRows: [[{ id: "payout-1" }]] });
  const result = await recordUniversityPayout(input, fake.database);
  assert.deepEqual(result, { ok: true, payoutId: "payout-1", operator: "Orange Money", dueXof: 1000 });
  assert.equal(fake.transactions(), 1);
  assert.equal(fake.selects[1]?.table, schema.universities);
  assert.equal(fake.selects[1]?.lock, "update");
  assert.equal(fake.selects[4]?.table, schema.universityPayouts);
  assert.equal(fake.inserts.length, 1);
  assert.equal(fake.inserts[0]?.table, schema.universityPayouts);
  assert.deepEqual(fake.inserts[0]?.values, {
    universityId: "univ-1",
    amountXof: 3000,
    operator: "Orange Money",
    operatorReference: "MP241205.1130.A12345",
    transferredAt: TRANSFERRED_AT,
    recordedBy: "chief-1",
    createdAt: NOW,
  });
});

test("recordUniversityPayout : montant égal au solde accepté, un franc de plus refusé", async () => {
  const exact = createMemoryDatabase({ selectedRows: acceptedRows({ earned: "1000", paid: "800" }), insertedRows: [[{ id: "p" }]] });
  assert.deepEqual(
    await recordUniversityPayout({ ...input, amountXof: 200 }, exact.database),
    { ok: true, payoutId: "p", operator: "Orange Money", dueXof: 0 },
  );
  const over = createMemoryDatabase({ selectedRows: acceptedRows({ earned: "1000", paid: "800" }) });
  assert.deepEqual(
    await recordUniversityPayout({ ...input, amountXof: 201 }, over.database),
    { ok: false, reason: "exceeds_balance" },
  );
  assert.equal(over.inserts.length, 0);
});

test("recordUniversityPayout : solde déjà négatif ou somme illisible → refus", async () => {
  for (const rows of [acceptedRows({ earned: "500", paid: "900" }), acceptedRows({ earned: "abc" })]) {
    const fake = createMemoryDatabase({ selectedRows: rows });
    assert.deepEqual(await recordUniversityPayout({ ...input, amountXof: 1 }, fake.database), { ok: false, reason: "exceeds_balance" });
    assert.equal(fake.inserts.length, 0);
  }
});

test("recordUniversityPayout : entrées invalides refusées sans transaction", async () => {
  for (const bad of [
    { actorId: "" },
    { universityId: "" },
    { amountXof: 0 },
    { amountXof: -5 },
    { amountXof: 1.5 },
    { amountXof: Number.NaN },
    { amountXof: UNIVERSITY_PAYOUT_MAX_XOF + 1 },
    { operatorReference: "" },
    { operatorReference: "abc" },
    { operatorReference: "-ABCDE" },
    { operatorReference: "REF 123" },
    { operatorReference: "R".repeat(65) },
    { transferredAt: new Date("invalid") },
    { transferredAt: new Date(NOW.getTime() + 5 * 60 * 1000 + 1) },
    { transferredAt: "2026-12-05" as unknown as Date },
    { phoneHash: "C".repeat(64) },
    { phoneHash: "c".repeat(63) },
  ]) {
    const fake = createMemoryDatabase();
    assert.deepEqual(await recordUniversityPayout({ ...input, ...bad }, fake.database), { ok: false, reason: "invalid_input" });
    assert.equal(fake.transactions(), 0);
  }
});

test("recordUniversityPayout : plafond et tolérance d'horloge acceptés", async () => {
  const atCap = createMemoryDatabase({
    selectedRows: acceptedRows({ earned: String(UNIVERSITY_PAYOUT_MAX_XOF), paid: "0" }),
    insertedRows: [[{ id: "p" }]],
  });
  const result = await recordUniversityPayout(
    { ...input, amountXof: UNIVERSITY_PAYOUT_MAX_XOF, transferredAt: new Date(NOW.getTime() + 5 * 60 * 1000) },
    atCap.database,
  );
  assert.equal(result.ok, true);
});

test("recordUniversityPayout : refusé pour un compte révoqué, un éditeur, un lecteur, un admin d'université ou absent", async () => {
  for (const actor of [
    { ...CHIEF, revokedAt: new Date("2026-12-01T00:00:00.000Z") },
    { ...CHIEF, role: "super_admin_editor" },
    { ...CHIEF, role: "super_admin_lector" },
    { ...CHIEF, role: "university_admin" },
  ]) {
    const fake = createMemoryDatabase({ selectedRows: [[actor]] });
    assert.deepEqual(await recordUniversityPayout(input, fake.database), { ok: false, reason: "not_authorized" });
    assert.equal(fake.inserts.length, 0);
  }
  const missing = createMemoryDatabase({ selectedRows: [[]] });
  assert.deepEqual(await recordUniversityPayout(input, missing.database), { ok: false, reason: "not_authorized" });
});

test("recordUniversityPayout : université absente ou sans coordonnées de versement → refus", async () => {
  const noUniversity = createMemoryDatabase({ selectedRows: [[CHIEF], []] });
  assert.deepEqual(await recordUniversityPayout(input, noUniversity.database), { ok: false, reason: "university_not_found" });
  const noDetails = createMemoryDatabase({ selectedRows: [[CHIEF], [{ id: "univ-1" }], []] });
  assert.deepEqual(await recordUniversityPayout(input, noDetails.database), { ok: false, reason: "no_payout_details" });
  assert.equal(noUniversity.inserts.length + noDetails.inserts.length, 0);
});

test("recordUniversityPayout : numéro non vérifié refusé ; vérifié par le siège accepté", async () => {
  const unverified = createMemoryDatabase({ selectedRows: [[CHIEF], [{ id: "univ-1" }], [{ operator: "Wave" }], [], []] });
  assert.deepEqual(await recordUniversityPayout(input, unverified.database), { ok: false, reason: "phone_not_verified" });
  assert.equal(unverified.inserts.length, 0);

  const manual = createMemoryDatabase({
    selectedRows: [[CHIEF], [{ id: "univ-1" }], [{ operator: "Wave" }], [], [{ id: "manual-1" }], [], [{ total: "4000" }], [{ total: "0" }]],
    insertedRows: [[{ id: "payout-2" }]],
  });
  assert.deepEqual(
    await recordUniversityPayout(input, manual.database),
    { ok: true, payoutId: "payout-2", operator: "Wave", dueXof: 1000 },
  );
  assert.equal(manual.selects[4]?.table, schema.payoutPhoneManualRequests);
});

test("recordUniversityPayout : référence déjà enregistrée → refus, avant et pendant l'insertion", async () => {
  const rows = acceptedRows();
  rows[4] = [{ id: "payout-0" }];
  const known = createMemoryDatabase({ selectedRows: rows });
  assert.deepEqual(await recordUniversityPayout(input, known.database), { ok: false, reason: "duplicate_reference" });
  assert.equal(known.inserts.length, 0);

  const race = createMemoryDatabase({ selectedRows: acceptedRows(), insertError: Object.assign(new Error("dup"), { code: "23505" }) });
  assert.deepEqual(await recordUniversityPayout(input, race.database), { ok: false, reason: "duplicate_reference" });
});

test("recordUniversityPayout : autre erreur de base remontée telle quelle", async () => {
  const failure = createMemoryDatabase({ selectedRows: acceptedRows(), insertError: Object.assign(new Error("boom"), { code: "23514" }) });
  await assert.rejects(recordUniversityPayout(input, failure.database), /boom/);
  const empty = createMemoryDatabase({ selectedRows: acceptedRows(), insertedRows: [[]] });
  await assert.rejects(recordUniversityPayout(input, empty.database), /university_payout_insert_failed/);
});

test("getUniversityPayoutBalance : sommes lues en nombres, solde négatif gardé", async () => {
  const fake = createMemoryDatabase({ selectedRows: [[{ total: "7000" }], [{ total: "2500" }]] });
  assert.deepEqual(await getUniversityPayoutBalance("univ-1", fake.database), { earnedXof: 7000, paidXof: 2500, dueXof: 4500 });
  assert.equal(fake.selects[0]?.table, schema.subscriptions);
  assert.equal(fake.selects[1]?.table, schema.universityPayouts);

  const negative = createMemoryDatabase({ selectedRows: [[{ total: "100" }], [{ total: "300" }]] });
  assert.deepEqual(await getUniversityPayoutBalance("univ-1", negative.database), { earnedXof: 100, paidXof: 300, dueXof: -200 });

  const empty = createMemoryDatabase({ selectedRows: [[], []] });
  assert.deepEqual(await getUniversityPayoutBalance("univ-1", empty.database), { earnedXof: 0, paidXof: 0, dueXof: 0 });

  const unreadable = createMemoryDatabase({ selectedRows: [[{ total: "1.5" }], [{ total: "0" }]] });
  assert.equal(await getUniversityPayoutBalance("univ-1", unreadable.database), null);

  const none = createMemoryDatabase();
  assert.equal(await getUniversityPayoutBalance("", none.database), null);
  assert.equal(none.selects.length, 0);
});

test("listUniversityPayouts : lit le registre de l'université ; identifiant vide → liste vide", async () => {
  const row = { id: "p", amountXof: 1000, operator: "Moov Money", operatorReference: "REF-1", transferredAt: NOW, createdAt: NOW };
  const fake = createMemoryDatabase({ selectedRows: [[row]] });
  assert.deepEqual(await listUniversityPayouts("univ-1", fake.database), [row]);
  assert.equal(fake.selects[0]?.table, schema.universityPayouts);

  const none = createMemoryDatabase();
  assert.deepEqual(await listUniversityPayouts("", none.database), []);
  assert.equal(none.selects.length, 0);
});

test("listUniversityPayoutOverview : solde par université, zéro sans paiement ni versement", async () => {
  const details = [
    { universityId: "u1", universityName: "Alpha", universityAcronym: "ALP", operator: "Orange Money", holderName: "A", numberEncrypted: "enc-1" },
    { universityId: "u2", universityName: "Beta", universityAcronym: null, operator: "Wave", holderName: "B", numberEncrypted: "enc-2" },
  ];
  const fake = createMemoryDatabase({
    selectedRows: [details, [{ universityId: "u1", total: "9000" }, { universityId: "u9", total: "50" }], [{ universityId: "u1", total: "4000" }]],
  });
  assert.deepEqual(await listUniversityPayoutOverview(fake.database), [
    { ...details[0], earnedXof: 9000, paidXof: 4000, dueXof: 5000 },
    { ...details[1], earnedXof: 0, paidXof: 0, dueXof: 0 },
  ]);
  assert.equal(fake.selects[0]?.table, schema.universityPayoutDetails);
  assert.equal(fake.selects[1]?.table, schema.subscriptions);
  assert.equal(fake.selects[2]?.table, schema.universityPayouts);
});

test("getUniversityPayoutNumberEncrypted : numéro chiffré ou null", async () => {
  const fake = createMemoryDatabase({ selectedRows: [[{ numberEncrypted: "enc-1" }]] });
  assert.equal(await getUniversityPayoutNumberEncrypted("u1", fake.database), "enc-1");
  assert.equal(fake.selects[0]?.table, schema.universityPayoutDetails);
  const missing = createMemoryDatabase({ selectedRows: [[]] });
  assert.equal(await getUniversityPayoutNumberEncrypted("u1", missing.database), null);
  const none = createMemoryDatabase();
  assert.equal(await getUniversityPayoutNumberEncrypted("", none.database), null);
  assert.equal(none.selects.length, 0);
});
