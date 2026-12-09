import assert from "node:assert/strict";
import test from "node:test";
import { decideProxyRefusal } from "../src/lib/proxy-refusal.mjs";

const base = { pathname: "/", rootDomain: "tablino.bf", authCentralHost: "auth.tablino.bf" };

test("decideProxyRefusal answers 404 for a malformed or foreign host", () => {
  for (const host of ["evil.com", "tablino.bf.evil.com", "eviltablino.bf", "a.b.tablino.bf", "_x.tablino.bf", "127.0.0.1", null, ""]) {
    assert.equal(decideProxyRefusal({ ...base, host }), 404, String(host));
  }
  assert.equal(decideProxyRefusal({ ...base, host: "evil.com", pathname: "/connexion" }), 404);
});

test("decideProxyRefusal keeps valid university, root and central hosts", () => {
  assert.equal(decideProxyRefusal({ ...base, host: "iscom.tablino.bf" }), null);
  assert.equal(decideProxyRefusal({ ...base, host: "ISCOM.tablino.bf" }), null);
  assert.equal(decideProxyRefusal({ ...base, host: "inconnue.tablino.bf" }), null);
  assert.equal(decideProxyRefusal({ ...base, host: "tablino.bf" }), null);
  assert.equal(decideProxyRefusal({ ...base, host: "auth.tablino.bf", pathname: "/api/auth/callback/google" }), null);
});

test("decideProxyRefusal never refuses the SasPay webhook by host", () => {
  assert.equal(decideProxyRefusal({ ...base, host: "1.2.3.4", pathname: "/api/paiement/saspay/webhook" }), null);
  assert.equal(decideProxyRefusal({ ...base, host: "1.2.3.4", pathname: "/api/paiement/saspay/webhook/x" }), 404);
  assert.equal(decideProxyRefusal({ ...base, host: "1.2.3.4", pathname: "/api/paiement/geniuspay/webhook" }), 404);
});

test("decideProxyRefusal does not refuse by host without a root domain", () => {
  assert.equal(decideProxyRefusal({ ...base, rootDomain: undefined, host: "evil.com" }), null);
  assert.equal(decideProxyRefusal({ ...base, rootDomain: "", host: "evil.com" }), null);
});

test("decideProxyRefusal matches the local setup", () => {
  const local = { pathname: "/", rootDomain: "localhost:3000", authCentralHost: "localhost:3000" };
  assert.equal(decideProxyRefusal({ ...local, host: "localhost:3000" }), null);
  assert.equal(decideProxyRefusal({ ...local, host: "iscom.localhost:3000" }), null);
  assert.equal(decideProxyRefusal({ ...local, host: "evil.com:3000" }), 404);
  // Le port est ignoré, comme dans la résolution de l'université (inspectUniversityHost).
  assert.equal(decideProxyRefusal({ ...local, host: "iscom.localhost:4000" }), null);
});

// Audit du 09/12, F3 : départ et rappel Google seulement sur l'hôte central.
test("decideProxyRefusal refuses the Google sign-in and callback outside the central host", () => {
  for (const host of ["iscom.tablino.bf", "tablino.bf", "inconnue.tablino.bf"]) {
    for (const pathname of [
      "/api/auth/signin",
      "/api/auth/signin/google",
      "/api/auth/callback/google",
      "/api/auth/callback/credentials",
      "/api/auth/%73ignin/google",
      "/api/auth/callback%2Fgoogle",
    ]) {
      assert.equal(decideProxyRefusal({ ...base, host, pathname }), 404, host + pathname);
    }
  }
});

test("decideProxyRefusal keeps the Google routes on the central host and other auth routes elsewhere", () => {
  for (const pathname of ["/api/auth/signin", "/api/auth/signin/google", "/api/auth/callback/google", "/api/auth/csrf"]) {
    assert.equal(decideProxyRefusal({ ...base, host: "auth.tablino.bf", pathname }), null, pathname);
  }
  for (const pathname of ["/api/auth/session", "/api/auth/csrf", "/api/auth/signinx", "/api/auth/%E0%A4%A"]) {
    assert.equal(decideProxyRefusal({ ...base, host: "iscom.tablino.bf", pathname }), null, pathname);
  }
});

test("decideProxyRefusal does not refuse the Google routes without a configured central host", () => {
  for (const authCentralHost of [undefined, ""]) {
    assert.equal(decideProxyRefusal({ ...base, authCentralHost, host: "iscom.tablino.bf", pathname: "/api/auth/signin/google" }), null);
  }
});

test("decideProxyRefusal keeps the local central host serving the Google routes", () => {
  const local = { rootDomain: "localhost:3000", authCentralHost: "localhost:3000" };
  assert.equal(decideProxyRefusal({ ...local, host: "localhost:3000", pathname: "/api/auth/callback/google" }), null);
  assert.equal(decideProxyRefusal({ ...local, host: "iscom.localhost:3000", pathname: "/api/auth/callback/google" }), 404);
});
