// Échecs d'envoi Brevo : configuration absente, refus de Brevo, réseau coupé.
// Aucune valeur secrète ne doit apparaître dans l'erreur levée.
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { sendVerificationEmail } from "../src/index";

const API_KEY = "xkeysib-integration-secret-value";
let previous: { apiKey?: string; sender?: string; fetch: typeof fetch };
let fetchCalls = 0;

beforeEach(() => {
  previous = {
    apiKey: process.env.BREVO_API_KEY,
    sender: process.env.BREVO_SENDER_EMAIL,
    fetch: globalThis.fetch,
  };
  fetchCalls = 0;
  process.env.BREVO_API_KEY = API_KEY;
  process.env.BREVO_SENDER_EMAIL = "sender@example.test";
});

afterEach(() => {
  globalThis.fetch = previous.fetch;
  if (previous.apiKey === undefined) delete process.env.BREVO_API_KEY;
  else process.env.BREVO_API_KEY = previous.apiKey;
  if (previous.sender === undefined) delete process.env.BREVO_SENDER_EMAIL;
  else process.env.BREVO_SENDER_EMAIL = previous.sender;
});

function assertNoSecret(error: unknown): void {
  const text = JSON.stringify(error, Object.getOwnPropertyNames(error as object));
  assert.doesNotMatch(text, /xkeysib/);
  assert.doesNotMatch(text, /123456/);
}

for (const missing of ["BREVO_API_KEY", "BREVO_SENDER_EMAIL"] as const) {
  test(`${missing} absent ou vide : erreur sans appel à Brevo`, async () => {
    globalThis.fetch = async () => { fetchCalls += 1; return new Response(null, { status: 201 }); };
    process.env[missing] = "  ";
    await assert.rejects(() => sendVerificationEmail("user@example.test", "123456"), /non configuré/);
    assert.equal(fetchCalls, 0);
  });
}

for (const status of [400, 401, 429, 500, 503]) {
  test(`Brevo répond ${status} : erreur levée avec le code, sans secret`, async () => {
    globalThis.fetch = async () => { fetchCalls += 1; return new Response("{\"message\":\"x\"}", { status }); };
    let caught: unknown;
    try {
      await sendVerificationEmail("user@example.test", "123456");
    } catch (error) {
      caught = error;
    }
    assert.ok(caught instanceof Error);
    assert.equal((caught as Error & { status?: number }).status, status);
    assert.equal(fetchCalls, 1);
    assertNoSecret(caught);
  });
}

test("réseau coupé : l'erreur remonte, l'appelant décide", async () => {
  globalThis.fetch = async () => { throw new TypeError("fetch failed"); };
  await assert.rejects(() => sendVerificationEmail("user@example.test", "123456"), /fetch failed/);
});
