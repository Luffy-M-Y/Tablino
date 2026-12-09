import assert from "node:assert/strict";
import test from "node:test";
import {
  canCreatePaymentCheckout,
  getStudentPaymentContact,
  listOpenPaymentCheckouts,
  markPaymentCheckoutCompleted,
  PAYMENT_CHECKOUT_HOURLY_LIMIT,
  PAYMENT_CHECKOUT_PER_USER,
  PAYMENT_CHECKOUT_READ_LIMIT,
  PAYMENT_CHECKOUT_SCAN_LIMIT,
  recordPaymentCheckout,
} from "../src/payment-checkouts";
import * as schema from "../src/schema";

// Harnais en mémoire : les lignes sont rendues dans l'ordre des requêtes (PostgreSQL n'est pas
// exécuté : conditions where, tri, index unique et onConflictDoNothing ne sont pas exercés ici).
function createMemoryDatabase({ selectedRows = [] }: { selectedRows?: unknown[][] } = {}) {
  const selects: Array<{ table?: unknown; limit?: number }> = [];
  const inserts: Array<{ table: unknown; values?: Record<string, unknown>; onConflict: boolean }> = [];
  const updates: Array<{ table: unknown; values?: Record<string, unknown>; where: boolean }> = [];

  const select = () => {
    const record: { table?: unknown; limit?: number } = {};
    selects.push(record);
    const query = {
      from: (table: unknown) => {
        record.table = table;
        return query;
      },
      where: () => query,
      orderBy: () => query,
      limit: async (count: number) => {
        record.limit = count;
        return selectedRows.shift() ?? [];
      },
    };
    return query;
  };
  const insert = (table: unknown) => ({
    values: (values: Record<string, unknown>) => {
      const record = { table, values, onConflict: false };
      inserts.push(record);
      return {
        onConflictDoNothing: async () => {
          record.onConflict = true;
        },
      };
    },
  });
  const update = (table: unknown) => ({
    set: (values: Record<string, unknown>) => {
      const record = { table, values, where: false };
      updates.push(record);
      return {
        where: async () => {
          record.where = true;
        },
      };
    },
  });
  return { database: { select, insert, update } as never, selects, inserts, updates };
}

const USER = "11111111-1111-4111-8111-111111111111";
const UNIVERSITY = "22222222-2222-4222-8222-222222222222";
const SESSION = "33333333-3333-4333-8333-333333333333";
const TRANSACTION = "44444444-4444-4444-8444-444444444444";
const NOW = new Date("2026-12-07T12:00:00.000Z");
const input = { provider: "saspay", sessionId: SESSION, userId: USER, universityId: UNIVERSITY, amountXof: 999 };

test("recordPaymentCheckout : insère la session de l'étudiant, sans erreur sur un doublon", async () => {
  const memory = createMemoryDatabase();
  assert.deepEqual(await recordPaymentCheckout(input, memory.database), { ok: true });
  assert.equal(memory.inserts.length, 1);
  assert.equal(memory.inserts[0].table, schema.paymentCheckouts);
  assert.deepEqual(memory.inserts[0].values, input);
  assert.equal(memory.inserts[0].onConflict, true);
});

test("recordPaymentCheckout : refuse toute entrée invalide sans écrire", async () => {
  const invalid = [
    { ...input, provider: "Sas Pay" },
    { ...input, provider: "" },
    { ...input, sessionId: "abc" },
    { ...input, sessionId: "a.b.c.d.e" },
    { ...input, sessionId: "x".repeat(65) },
    { ...input, userId: "user-1" },
    { ...input, universityId: "" },
    { ...input, amountXof: 0 },
    { ...input, amountXof: -999 },
    { ...input, amountXof: 9.5 },
  ];
  for (const value of invalid) {
    const memory = createMemoryDatabase();
    assert.deepEqual(await recordPaymentCheckout(value, memory.database), { ok: false, reason: "invalid_input" });
    assert.equal(memory.inserts.length, 0);
  }
});

test("listOpenPaymentCheckouts : lit au plus 500 lignes et écarte un identifiant invalide", async () => {
  const good = { sessionId: SESSION, userId: USER, universityId: UNIVERSITY, amountXof: 999, createdAt: NOW };
  const memory = createMemoryDatabase({ selectedRows: [[good, { ...good, sessionId: "a.b" }]] });
  assert.deepEqual(await listOpenPaymentCheckouts({ provider: "saspay", now: NOW }, memory.database), [good]);
  assert.equal(memory.selects[0].table, schema.paymentCheckouts);
  assert.equal(memory.selects[0].limit, PAYMENT_CHECKOUT_READ_LIMIT);
  assert.equal(PAYMENT_CHECKOUT_READ_LIMIT, 500);
  assert.equal(PAYMENT_CHECKOUT_SCAN_LIMIT, 200);
  assert.equal(PAYMENT_CHECKOUT_PER_USER, 3);
});

// Audit du 09/12, F1 : un étudiant qui multiplie les sessions ne doit pas évincer celle d'un autre.
test("listOpenPaymentCheckouts : 3 sessions au plus par étudiant, la session d'un autre reste", async () => {
  const spammer = "55555555-5555-4555-8555-555555555555";
  const spam = Array.from({ length: 30 }, (_, index) => ({
    sessionId: "spam-session-" + index,
    userId: spammer,
    universityId: UNIVERSITY,
    amountXof: 999,
    createdAt: new Date(NOW.getTime() - index * 1000),
  }));
  const victim = { sessionId: SESSION, userId: USER, universityId: UNIVERSITY, amountXof: 999, createdAt: new Date(NOW.getTime() - 3_600_000) };
  const memory = createMemoryDatabase({ selectedRows: [[...spam, victim]] });
  const rows = await listOpenPaymentCheckouts({ provider: "saspay", now: NOW }, memory.database);
  assert.deepEqual(rows.map((row) => row.sessionId), ["spam-session-0", "spam-session-1", "spam-session-2", SESSION]);
});

test("listOpenPaymentCheckouts : 200 sessions au plus en tout", async () => {
  const rows = Array.from({ length: 450 }, (_, index) => ({
    sessionId: "session-" + index,
    userId: "00000000-0000-4000-8000-" + String(index).padStart(12, "0"),
    universityId: UNIVERSITY,
    amountXof: 999,
    createdAt: NOW,
  }));
  const memory = createMemoryDatabase({ selectedRows: [rows] });
  const kept = await listOpenPaymentCheckouts({ provider: "saspay", now: NOW }, memory.database);
  assert.equal(kept.length, 200);
  assert.equal(kept[199].sessionId, "session-199");
});

test("canCreatePaymentCheckout : vrai sous 5 sessions dans l'heure, faux à 5 et au-delà", async () => {
  assert.equal(PAYMENT_CHECKOUT_HOURLY_LIMIT, 5);
  for (const [total, expected] of [[0, true], [4, true], [5, false], [12, false]] as const) {
    const memory = createMemoryDatabase({ selectedRows: [[{ total }]] });
    assert.equal(await canCreatePaymentCheckout({ provider: "saspay", userId: USER, now: NOW }, memory.database), expected);
    assert.equal(memory.selects[0].table, schema.paymentCheckouts);
  }
});

test("canCreatePaymentCheckout : compte rendu en texte par PostgreSQL, et compte illisible refusé", async () => {
  const text = createMemoryDatabase({ selectedRows: [[{ total: "5" }]] });
  assert.equal(await canCreatePaymentCheckout({ provider: "saspay", userId: USER, now: NOW }, text.database), false);
  const unreadable = createMemoryDatabase({ selectedRows: [[{ total: "abc" }]] });
  assert.equal(await canCreatePaymentCheckout({ provider: "saspay", userId: USER, now: NOW }, unreadable.database), false);
});

test("canCreatePaymentCheckout : entrée invalide, null sans lecture", async () => {
  for (const value of [
    { provider: "SAS PAY", userId: USER, now: NOW },
    { provider: "saspay", userId: "user-1", now: NOW },
  ]) {
    const memory = createMemoryDatabase();
    assert.equal(await canCreatePaymentCheckout(value, memory.database), null);
    assert.equal(memory.selects.length, 0);
  }
});

test("listOpenPaymentCheckouts : fournisseur invalide, aucune lecture", async () => {
  const memory = createMemoryDatabase();
  assert.deepEqual(await listOpenPaymentCheckouts({ provider: "SAS PAY", now: NOW }, memory.database), []);
  assert.equal(memory.selects.length, 0);
});

test("markPaymentCheckoutCompleted : pose la transaction et la date", async () => {
  const memory = createMemoryDatabase();
  await markPaymentCheckoutCompleted({ provider: "saspay", sessionId: SESSION, transactionId: TRANSACTION, now: NOW }, memory.database);
  assert.equal(memory.updates.length, 1);
  assert.equal(memory.updates[0].table, schema.paymentCheckouts);
  assert.deepEqual(memory.updates[0].values, { transactionId: TRANSACTION, completedAt: NOW });
  assert.equal(memory.updates[0].where, true);
});

test("markPaymentCheckoutCompleted : identifiants invalides, aucune écriture", async () => {
  for (const value of [
    { provider: "saspay", sessionId: "a.b", transactionId: TRANSACTION, now: NOW },
    { provider: "saspay", sessionId: SESSION, transactionId: "", now: NOW },
    { provider: "", sessionId: SESSION, transactionId: TRANSACTION, now: NOW },
  ]) {
    const memory = createMemoryDatabase();
    await markPaymentCheckoutCompleted(value, memory.database);
    assert.equal(memory.updates.length, 0);
  }
});

test("getStudentPaymentContact : e-mail et nom d'un étudiant, nom vide ramené à null", async () => {
  const memory = createMemoryDatabase({ selectedRows: [[{ email: "e@u.example.test", name: "  Awa  ", role: "student" }]] });
  assert.deepEqual(await getStudentPaymentContact(USER, memory.database), { email: "e@u.example.test", name: "Awa" });
  const blank = createMemoryDatabase({ selectedRows: [[{ email: "e@u.example.test", name: "  ", role: "student" }]] });
  assert.deepEqual(await getStudentPaymentContact(USER, blank.database), { email: "e@u.example.test", name: null });
});

test("getStudentPaymentContact : refuse un autre rôle, un compte absent ou un identifiant invalide", async () => {
  const admin = createMemoryDatabase({ selectedRows: [[{ email: "a@u.example.test", name: "A", role: "university_admin" }]] });
  assert.equal(await getStudentPaymentContact(USER, admin.database), null);
  const absent = createMemoryDatabase({ selectedRows: [[]] });
  assert.equal(await getStudentPaymentContact(USER, absent.database), null);
  const invalid = createMemoryDatabase();
  assert.equal(await getStudentPaymentContact("user-1", invalid.database), null);
  assert.equal(invalid.selects.length, 0);
});
