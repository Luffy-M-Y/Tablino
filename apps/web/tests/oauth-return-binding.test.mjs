import assert from "node:assert/strict";
import test from "node:test";
import {
  appendOauthReturnSignature,
  createOauthReturnBinding,
  getOauthReturnBindingCookieOptions,
  isOauthReturnBindingValue,
  OAUTH_RETURN_BINDING_COOKIE_NAME,
  serializeOauthReturnBindingCookie,
  signOauthReturnCode,
  verifyOauthReturnCode,
} from "../src/lib/oauth-return-binding.mjs";

const SECRET = "test-secret-with-enough-length";
const CODE = "transfer-code-value";

test("binding is deterministic per ticket and differs between tickets", () => {
  const a = createOauthReturnBinding("ticket-a", SECRET);
  assert.equal(a, createOauthReturnBinding("ticket-a", SECRET));
  assert.notEqual(a, createOauthReturnBinding("ticket-b", SECRET));
  assert.ok(isOauthReturnBindingValue(a));
});

test("binding depends on the secret", () => {
  assert.notEqual(createOauthReturnBinding("ticket-a", SECRET), createOauthReturnBinding("ticket-a", SECRET + "x"));
});

test("binding refuses missing ticket or secret", () => {
  assert.equal(createOauthReturnBinding("", SECRET), null);
  assert.equal(createOauthReturnBinding("ticket-a", ""), null);
  assert.equal(createOauthReturnBinding("ticket-a", undefined), null);
});

test("the browser that started the flow is accepted", () => {
  const binding = createOauthReturnBinding("ticket-a", SECRET);
  const signature = signOauthReturnCode(CODE, binding, SECRET);
  assert.equal(verifyOauthReturnCode({ code: CODE, binding, signature, secret: SECRET }), true);
});

test("another browser (other or no binding cookie) is refused: login CSRF", () => {
  const attacker = createOauthReturnBinding("ticket-attacker", SECRET);
  const victim = createOauthReturnBinding("ticket-victim", SECRET);
  const signature = signOauthReturnCode(CODE, attacker, SECRET);
  assert.equal(verifyOauthReturnCode({ code: CODE, binding: victim, signature, secret: SECRET }), false);
  assert.equal(verifyOauthReturnCode({ code: CODE, binding: undefined, signature, secret: SECRET }), false);
  assert.equal(verifyOauthReturnCode({ code: CODE, binding: "", signature, secret: SECRET }), false);
});

test("missing, malformed or forged signature is refused", () => {
  const binding = createOauthReturnBinding("ticket-a", SECRET);
  const signature = signOauthReturnCode(CODE, binding, SECRET);
  assert.equal(verifyOauthReturnCode({ code: CODE, binding, signature: null, secret: SECRET }), false);
  assert.equal(verifyOauthReturnCode({ code: CODE, binding, signature: "abc", secret: SECRET }), false);
  assert.equal(verifyOauthReturnCode({ code: CODE, binding, signature: signOauthReturnCode(CODE, binding, "other-secret"), secret: SECRET }), false);
  assert.equal(verifyOauthReturnCode({ code: CODE, binding, signature: binding, secret: SECRET }), false);
});

test("signature is tied to the code", () => {
  const binding = createOauthReturnBinding("ticket-a", SECRET);
  const signature = signOauthReturnCode(CODE, binding, SECRET);
  assert.equal(verifyOauthReturnCode({ code: "other-code", binding, signature, secret: SECRET }), false);
});

test("verification refuses a missing secret", () => {
  const binding = createOauthReturnBinding("ticket-a", SECRET);
  const signature = signOauthReturnCode(CODE, binding, SECRET);
  assert.equal(verifyOauthReturnCode({ code: CODE, binding, signature, secret: undefined }), false);
  assert.equal(signOauthReturnCode(CODE, "not-a-binding", SECRET), null);
  assert.equal(signOauthReturnCode("", binding, SECRET), null);
});

test("signature is appended to the return URL", () => {
  const binding = createOauthReturnBinding("ticket-a", SECRET);
  const signature = signOauthReturnCode(CODE, binding, SECRET);
  assert.equal(
    appendOauthReturnSignature("http://iscom.localhost:3000/auth-central/return?code=abc", signature),
    `http://iscom.localhost:3000/auth-central/return?code=abc&binding=${signature}`,
  );
  assert.equal(appendOauthReturnSignature("http://x/auth-central/return?code=abc", "bad"), null);
  assert.equal(appendOauthReturnSignature("", signature), null);
});

test("cookie is HttpOnly, SameSite=Lax, limited to /auth-central, Secure only when asked", () => {
  assert.deepEqual(getOauthReturnBindingCookieOptions(true), { httpOnly: true, sameSite: "lax", path: "/auth-central", maxAge: 900, secure: true });
  assert.equal(getOauthReturnBindingCookieOptions(false).secure, false);
  const header = serializeOauthReturnBindingCookie("v", true);
  assert.equal(header, `${OAUTH_RETURN_BINDING_COOKIE_NAME}=v; Max-Age=900; Path=/auth-central; HttpOnly; SameSite=Lax; Secure`);
  assert.ok(!serializeOauthReturnBindingCookie("v", false).includes("Secure"));
});
