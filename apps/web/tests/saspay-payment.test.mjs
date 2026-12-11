import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import {
  buildCheckoutRequest,
  buildPaymentReturnUrl,
  createPaymentReferenceToken,
  decideSasPayConfirmation,
  describeSasPayFailure,
  formatSasPayAmount,
  isSameOriginRequest,
  isSasPayCheckoutUrl,
  isSasPayId,
  parseCheckoutCreateResponse,
  parseCheckoutSession,
  parseCheckoutStatus,
  parsePaymentVerification,
  parseWebhookEvent,
  readLimitedText,
  resolveNetAmount,
  resolveSasPayConfig,
  SASPAY_API_BASES,
  verifyPaymentReferenceToken,
  verifyWebhookSignature,
} from "../src/lib/saspay-payment.mjs";

const userId = "11111111-1111-4111-8111-111111111111";
const universityId = "22222222-2222-4222-8222-222222222222";
const sessionId = "33333333-3333-4333-8333-333333333333";
const transactionId = "44444444-4444-4444-8444-444444444444";
const secret = "test-secret";
const now = new Date("2026-12-07T12:00:00Z");
const liveKey = "sk_live_" + "a".repeat(24);
const testKey = "sk_test_" + "b".repeat(24);

test("resolveSasPayConfig : live exigé en production, sauf SASPAY_ENVIRONMENT=sandbox", () => {
  assert.deepEqual(resolveSasPayConfig({ NODE_ENV: "production", SASPAY_API_KEY: liveKey }), {
    ok: true, environment: "live", apiBase: SASPAY_API_BASES.live, apiKey: liveKey, sandboxInProduction: false,
  });
  assert.deepEqual(resolveSasPayConfig({ NODE_ENV: "production", SASPAY_ENVIRONMENT: "sandbox", SASPAY_API_KEY: testKey }), {
    ok: true, environment: "sandbox", apiBase: SASPAY_API_BASES.sandbox, apiKey: testKey, sandboxInProduction: true,
  });
  for (const value of [undefined, "", "Sandbox", "test", "live"]) {
    const config = resolveSasPayConfig({ NODE_ENV: "production", SASPAY_ENVIRONMENT: value, SASPAY_API_KEY: liveKey });
    assert.equal(config.ok && config.environment, "live", String(value));
  }
});

test("resolveSasPayConfig : bac à sable par défaut hors production, live sur demande", () => {
  const sandbox = resolveSasPayConfig({ NODE_ENV: "development", SASPAY_API_KEY: testKey });
  assert.equal(sandbox.ok && sandbox.apiBase, "https://sandbox-api.saspay.me/api/v1");
  const live = resolveSasPayConfig({ NODE_ENV: "development", SASPAY_ENVIRONMENT: "live", SASPAY_API_KEY: liveKey });
  assert.equal(live.ok && live.apiBase, "https://api.saspay.me/api/v1");
});

test("resolveSasPayConfig : refuse une clé absente, courte ou d'un autre environnement", () => {
  for (const env of [
    { NODE_ENV: "production" },
    { NODE_ENV: "production", SASPAY_API_KEY: "" },
    { NODE_ENV: "production", SASPAY_API_KEY: testKey },
    { NODE_ENV: "production", SASPAY_ENVIRONMENT: "sandbox", SASPAY_API_KEY: liveKey },
    { NODE_ENV: "development", SASPAY_API_KEY: liveKey },
    { NODE_ENV: "production", SASPAY_API_KEY: "sk_live_x" },
  ]) {
    assert.deepEqual(resolveSasPayConfig(env), { ok: false }, JSON.stringify({ ...env, SASPAY_API_KEY: env.SASPAY_API_KEY?.length }));
  }
});

test("page de paiement : https et hôte SasPay exact de l'environnement seulement", () => {
  assert.equal(isSasPayCheckoutUrl("https://checkout.saspay.me/checkout/abc", "live"), true);
  assert.equal(isSasPayCheckoutUrl("https://sandbox-checkout.saspay.me/checkout/abc", "sandbox"), true);
  for (const [value, environment] of [
    ["https://sandbox-checkout.saspay.me/checkout/abc", "live"],
    ["https://checkout.saspay.me/checkout/abc", "sandbox"],
    ["https://pay.saspay.me/checkout/abc", "live"],
    ["http://checkout.saspay.me/checkout/abc", "live"],
    ["https://checkout.saspay.me.evil.example/x", "live"],
    ["https://checkout.saspay.me:8443/x", "live"],
    ["https://user:pass@checkout.saspay.me/x", "live"],
    ["https://checkout.saspay.me/x", "toString"],
    ["not a url", "live"],
    [null, "live"],
  ]) {
    assert.equal(isSasPayCheckoutUrl(value, environment), false, String(value) + " " + environment);
  }
});

test("same-origin check requires a matching Origin header", () => {
  assert.equal(isSameOriginRequest("http://iscom.localhost:3000", "iscom.localhost:3000"), true);
  assert.equal(isSameOriginRequest(null, "iscom.localhost:3000"), false);
  assert.equal(isSameOriginRequest("http://evil.localhost:3000", "iscom.localhost:3000"), false);
  assert.equal(isSameOriginRequest("null", "iscom.localhost:3000"), false);
  assert.equal(isSameOriginRequest("http://iscom.localhost:3000", null), false);
});

test("return URL is built on the university host and refuses invalid hosts", () => {
  assert.equal(buildPaymentReturnUrl("iscom.localhost:3000", false), "http://iscom.localhost:3000/paiement/retour");
  assert.equal(buildPaymentReturnUrl("ISCOM.tablino.example", true), "https://iscom.tablino.example/paiement/retour");
  for (const host of [null, "", "evil.example/path", "a b", "user@evil.example"]) {
    assert.equal(buildPaymentReturnUrl(host, true), null, String(host));
  }
});

test("création : 999.00 XOF, Burkina, frais déduits (DEDUCTED), nom par défaut", () => {
  const metadata = { user_id: userId, university_id: universityId, plan: "premium_pro" };
  assert.deepEqual(buildCheckoutRequest({
    amount: 999, description: "MyTablino Pro (30 jours)", returnUrl: "https://iscom.example/paiement/retour",
    customerEmail: "e@u.example.test", customerName: null, metadata,
  }), {
    amount: "999.00",
    currency: "XOF",
    description: "MyTablino Pro (30 jours)",
    country: "BF",
    customer_email: "e@u.example.test",
    customer_name: "Étudiant MyTablino",
    return_url: "https://iscom.example/paiement/retour",
    metadata,
    fee_charge_mode: "DEDUCTED",
  });
  const named = buildCheckoutRequest({ amount: 999, description: "d", returnUrl: "r", customerEmail: "e@u.example.test", customerName: "  Awa  ", metadata });
  assert.equal(named.customer_name, "Awa");
  assert.equal(buildCheckoutRequest({ amount: 999, description: "d", returnUrl: "r", customerEmail: "", customerName: "A", metadata }), null);
  for (const amount of [0, -1, 9.5, Number.NaN]) assert.equal(formatSasPayAmount(amount), null, String(amount));
});

test("réponse de création : identifiant UUID et page SasPay, enveloppe ou objet nu", () => {
  const data = { id: sessionId, checkout_url: "https://sandbox-checkout.saspay.me/checkout/abc" };
  const expected = { ok: true, sessionId, checkoutUrl: data.checkout_url };
  assert.deepEqual(parseCheckoutCreateResponse({ success: true, data, code: 201 }, "sandbox"), expected);
  assert.deepEqual(parseCheckoutCreateResponse(data, "sandbox"), expected);
  for (const body of [
    { success: false, error: { code: "x" } },
    { success: true, data: { ...data, id: "abc.def" } },
    { success: true, data: { ...data, checkout_url: "https://evil.example/checkout" } },
    { success: true, data },
    null,
  ]) {
    assert.deepEqual(parseCheckoutCreateResponse(body, body?.data === data && body.success ? "live" : "sandbox"), { ok: false });
  }
});

test("diagnostic d'échec : formes seulement, jamais les valeurs client", () => {
  const diagnostic = describeSasPayFailure(422, {
    success: false,
    error: { customer_email: ["Saisissez une adresse valide."], code: "validation_error", message: "e@u.example.test" },
  });
  assert.deepEqual(diagnostic, {
    status: 422, errorCode: "validation_error", fields: ["customer_email"], dataKeys: [], idValid: false, checkoutHost: null,
  });
  assert.doesNotMatch(JSON.stringify(diagnostic), /u\.example\.test/);
  assert.equal(describeSasPayFailure("network_error", null).status, "network_error");
});

const session = {
  id: sessionId, status: "PAID", amount: 999, currency: "XOF", userId, universityId, plan: "premium_pro",
};
const status = { id: sessionId, status: "PAID", transactionId };
const payment = {
  id: transactionId, status: "SUCCESS", requestedAmount: 999, debitedAmount: 999, feeChargeMode: "DEDUCTED", clientFee: 53, netAmount: 946, currency: "XOF",
};
const expected = { userId, universityId, plan: "premium_pro", amount: 999 };

test("lecture : session, état et paiement relus", () => {
  assert.deepEqual(parseCheckoutSession({
    success: true,
    data: { id: sessionId, status: "PAID", amount: "999.00", currency: "XOF", metadata: { user_id: userId, university_id: universityId, plan: "premium_pro" } },
  }), { ok: true, session });
  assert.deepEqual(parseCheckoutStatus({ success: true, data: { id: sessionId, status: "PAID", transaction_id: transactionId } }), { ok: true, status });
  assert.deepEqual(parseCheckoutStatus({ id: sessionId, status: "PENDING", transaction_id: null }), {
    ok: true, status: { id: sessionId, status: "PENDING", transactionId: null },
  });
  assert.deepEqual(parsePaymentVerification({
    success: true,
    data: {
      id: transactionId, status: "SUCCESS", requested_amount: "999.00", debited_amount: "999.00",
      fee_charge_mode: "DEDUCTED", client_fee: "53.00", net_amount: "946.00", currency: "XOF",
    },
  }), { ok: true, payment });
  for (const parse of [parseCheckoutSession, parseCheckoutStatus, parsePaymentVerification]) {
    assert.deepEqual(parse({ success: true, data: { id: "bad", status: "PAID" } }), { ok: false });
    assert.deepEqual(parse({ success: false, error: {} }), { ok: false });
  }
});

test("confirmation : 999 F débités en mode DEDUCTED (frais retirés du net), même étudiant", () => {
  assert.deepEqual(decideSasPayConfirmation({ sessionId, session, status, payment, expected }), {
    ok: true, transactionId, amount: 999, plan: "premium_pro", netAmount: 946,
  });
});

test("net : entier entre 1 et le montant payé, sinon null (part sur le brut)", () => {
  assert.equal(resolveNetAmount(946, 999), 946);
  assert.equal(resolveNetAmount(999, 999), 999);
  for (const value of [0, -1, 1000, 949.05, Number.NaN]) assert.equal(resolveNetAmount(value, 999), null, String(value));
  assert.equal(decideSasPayConfirmation({ sessionId, session, status, payment: { ...payment, netAmount: Number.NaN }, expected }).netAmount, null);
});

test("confirmation : en attente, échec ou annulation", () => {
  const cases = [
    [{ status: { ...status, status: "PENDING", transactionId: null } }, "pending"],
    [{ status: { ...status, transactionId: null } }, "pending"],
    [{ status: { ...status, status: "EXPIRED" } }, "failed"],
    [{ status: { ...status, status: "CANCELLED" } }, "failed"],
    [{ payment: { ...payment, status: "PENDING" } }, "pending"],
    [{ payment: { ...payment, status: "FAILED" } }, "failed"],
    [{ payment: { ...payment, status: "CANCELLED" } }, "failed"],
  ];
  for (const [override, reason] of cases) {
    assert.deepEqual(decideSasPayConfirmation({ sessionId, session, status, payment, expected, ...override }), { ok: false, reason }, JSON.stringify(override));
  }
});

test("confirmation : refuse toute différence (session, étudiant, offre, devise, montant, frais)", () => {
  const cases = [
    [{ status: { ...status, id: transactionId } }, "reference_mismatch"],
    [{ session: { ...session, id: transactionId } }, "reference_mismatch"],
    [{ session: null }, "reference_mismatch"],
    [{ payment: { ...payment, id: sessionId } }, "reference_mismatch"],
    [{ payment: null }, "reference_mismatch"],
    [{ session: { ...session, userId: universityId } }, "owner_mismatch"],
    [{ session: { ...session, userId: null } }, "owner_mismatch"],
    [{ session: { ...session, universityId: userId } }, "owner_mismatch"],
    [{ session: { ...session, plan: "premium_max" } }, "plan_mismatch"],
    [{ session: { ...session, plan: null } }, "plan_mismatch"],
    [{ payment: { ...payment, currency: "EUR" } }, "currency_mismatch"],
    [{ payment: { ...payment, currency: null } }, "currency_mismatch"],
    [{ session: { ...session, currency: "EUR" } }, "currency_mismatch"],
    [{ session: { ...session, amount: 200 } }, "amount_mismatch"],
    [{ payment: { ...payment, requestedAmount: 200 } }, "amount_mismatch"],
    [{ payment: { ...payment, debitedAmount: 1049 } }, "amount_mismatch"],
    [{ payment: { ...payment, debitedAmount: Number.NaN } }, "amount_mismatch"],
    [{ payment: { ...payment, feeChargeMode: "ADD_ON" } }, "client_fee"],
    [{ payment: { ...payment, feeChargeMode: null } }, "client_fee"],
    [{ payment: { ...payment, feeChargeMode: "deducted" } }, "client_fee"],
    [{ payment: { ...payment, debitedAmount: 1052, feeChargeMode: "ADD_ON" } }, "amount_mismatch"],
  ];
  for (const [override, reason] of cases) {
    assert.deepEqual(decideSasPayConfirmation({ sessionId, session, status, payment, expected, ...override }), { ok: false, reason }, JSON.stringify(override));
  }
});

test("jeton du cookie : aller-retour pour le même étudiant avant expiration", () => {
  const token = createPaymentReferenceToken({ reference: sessionId, userId, now, secret });
  assert.equal(typeof token, "string");
  assert.equal(verifyPaymentReferenceToken(token, { userId, now, secret }), sessionId);
  assert.equal(verifyPaymentReferenceToken(token, { userId, now: new Date(now.getTime() + 1799_000), secret }), sessionId);
});

test("jeton du cookie : refusé expiré, modifié, pour un autre étudiant ou un autre secret", () => {
  const token = createPaymentReferenceToken({ reference: sessionId, userId, now, secret });
  assert.equal(verifyPaymentReferenceToken(token, { userId, now: new Date(now.getTime() + 1800_000), secret }), null);
  assert.equal(verifyPaymentReferenceToken(token, { userId: universityId, now, secret }), null);
  assert.equal(verifyPaymentReferenceToken(token, { userId, now, secret: "other" }), null);
  assert.equal(verifyPaymentReferenceToken(token.replace(sessionId, transactionId), { userId, now, secret }), null);
  for (const value of [undefined, "", "a.b.c", token + ".x"]) {
    assert.equal(verifyPaymentReferenceToken(value, { userId, now, secret }), null, String(value));
  }
});

test("jeton du cookie : non créé sans secret ou avec une entrée invalide", () => {
  assert.equal(createPaymentReferenceToken({ reference: sessionId, userId, now, secret: "" }), null);
  assert.equal(createPaymentReferenceToken({ reference: sessionId, userId, now, secret: undefined }), null);
  assert.equal(createPaymentReferenceToken({ reference: "MTX-A1B2C3D4E5", userId, now, secret }), null);
  assert.equal(createPaymentReferenceToken({ reference: sessionId, userId: "not-a-uuid", now, secret }), null);
  assert.equal(isSasPayId("a.b"), false);
});

function streamOf(chunks) {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
}

test("limited body reader returns UTF-8 text up to the limit, even split mid-character", async () => {
  const bytes = Buffer.from("café", "utf8");
  assert.equal(await readLimitedText(streamOf([bytes.subarray(0, 4), bytes.subarray(4)]), 5), "café");
  assert.equal(await readLimitedText(streamOf([Buffer.from("abc")]), 3), "abc");
  assert.equal(await readLimitedText(null, 10), "");
  assert.equal(await readLimitedText(streamOf([]), 10), "");
});

test("limited body reader stops and returns null past the limit", async () => {
  let pulled = 0;
  const endless = new ReadableStream({
    pull(controller) {
      pulled += 1;
      controller.enqueue(Buffer.alloc(1024));
    },
  });
  assert.equal(await readLimitedText(endless, 4096), null);
  assert.ok(pulled <= 6, String(pulled));
  assert.equal(await readLimitedText(streamOf([Buffer.from("abcd")]), 3), null);
});

const webhookSecret = "whsec_test";
const webhookTimestamp = String(Math.floor(now.getTime() / 1000));
function webhookSign(body, timestamp = webhookTimestamp, key = webhookSecret) {
  return createHmac("sha256", key).update(timestamp + "." + body).digest("hex");
}
const webhookBody = JSON.stringify({
  event: "transaction.success",
  data: { id: transactionId, reference: "TXN-2026-000456", status: "SUCCESS", amount: "999.00", network: "moov_bf" },
});
function verifyWebhook(overrides = {}) {
  return verifyWebhookSignature({
    rawBody: webhookBody,
    signature: webhookSign(webhookBody),
    timestamp: webhookTimestamp,
    secret: webhookSecret,
    now,
    ...overrides,
  });
}

test("webhook : signature hexadécimale du corps brut acceptée (casse indifférente)", () => {
  assert.deepEqual(verifyWebhook(), { ok: true, payload: JSON.parse(webhookBody) });
  assert.equal(verifyWebhook({ signature: webhookSign(webhookBody).toUpperCase() }).ok, true);
});

test("webhook : refuse un autre secret, un corps modifié, une signature mal formée ou d'un autre horodatage", () => {
  const invalid = { ok: false, reason: "invalid_signature" };
  assert.deepEqual(verifyWebhook({ signature: webhookSign(webhookBody, webhookTimestamp, "other") }), invalid);
  assert.deepEqual(verifyWebhook({ rawBody: webhookBody.replace("999.00", "1.00") }), invalid);
  assert.deepEqual(verifyWebhook({ signature: "sha256=" + webhookSign(webhookBody) }), invalid);
  assert.deepEqual(verifyWebhook({ signature: null }), invalid);
  assert.deepEqual(verifyWebhook({ timestamp: null }), invalid);
  assert.deepEqual(verifyWebhook({ timestamp: "1.5" }), invalid);
  assert.deepEqual(verifyWebhook({ timestamp: String(Number(webhookTimestamp) + 1) }), invalid);
});

test("webhook : secret absent, horodatage hors fenêtre de 5 min, corps non objet", () => {
  assert.deepEqual(verifyWebhook({ secret: "" }), { ok: false, reason: "missing_secret" });
  assert.deepEqual(verifyWebhook({ secret: undefined }), { ok: false, reason: "missing_secret" });
  const old = String(Number(webhookTimestamp) - 301);
  assert.deepEqual(verifyWebhook({ timestamp: old, signature: webhookSign(webhookBody, old) }), { ok: false, reason: "stale_timestamp" });
  const future = String(Number(webhookTimestamp) + 301);
  assert.deepEqual(verifyWebhook({ timestamp: future, signature: webhookSign(webhookBody, future) }), { ok: false, reason: "stale_timestamp" });
  const edge = String(Number(webhookTimestamp) - 300);
  assert.equal(verifyWebhook({ timestamp: edge, signature: webhookSign(webhookBody, edge) }).ok, true);
  for (const body of ["[1]", "\"x\"", "not json"]) {
    assert.deepEqual(verifyWebhook({ rawBody: body, signature: webhookSign(body) }), { ok: false, reason: "invalid_body" }, body);
  }
});

test("webhook : type d'événement et identifiant de transaction valide seulement", () => {
  assert.deepEqual(parseWebhookEvent(JSON.parse(webhookBody)), { event: "transaction.success", transactionId });
  assert.deepEqual(parseWebhookEvent({ event: "transaction.success", data: { id: transactionId.toUpperCase() } }), {
    event: "transaction.success", transactionId,
  });
  assert.deepEqual(parseWebhookEvent({ event: "webhook.test", data: { id: "x.y" } }), { event: "webhook.test", transactionId: null });
  assert.deepEqual(parseWebhookEvent(null), { event: null, transactionId: null });
});
