import assert from "node:assert/strict";
import test from "node:test";
import { createAuthOptions } from "../src/index";
import { googleAuthContexts } from "../src/google-auth-context";
import { AUTH_ADMIN_GOOGLE_ERROR_PATH } from "../src/admin-google-signin";

process.env.NEXTAUTH_SECRET = "test-secret-long-enough-for-hkdf-32bytes";

const SIGNUP_URL = "http://inscription-admin.localhost:3001/signup?google=inconnu";
const UNIVERSITY_RESOLVER = async () => "univ-1";
const SUPER_LOGIN_RESOLVER = async () => ({ flow: "super_login" as const, transactionId: "tx-super" });

function createFakeGoogleAuthContextService() {
  const deletes: string[] = [];
  return {
    deletes,
    service: {
      async record() {
        return { accepted: true };
      },
      async consume() {
        return null;
      },
      async delete(providerAccountId: string, surface: "admin" | "web") {
        deletes.push(`${surface}:${providerAccountId}`);
      },
    },
  };
}

function captureConsoleWarn() {
  const messages: string[] = [];
  const original = console.warn;
  console.warn = (...args: unknown[]) => {
    messages.push(args.map(String).join(" "));
  };
  return { messages, restore: () => { console.warn = original; } };
}

async function runSignIn(overrides: Record<string, unknown> = {}) {
  const originalMethods = { ...googleAuthContexts };
  const fake = createFakeGoogleAuthContextService();
  Object.assign(googleAuthContexts, fake.service);
  const warnCapture = captureConsoleWarn();
  let resolverCalls = 0;

  try {
    const options = createAuthOptions({
      surface: "admin",
      isAuthAdminCentral: true,
      getCurrentUniversityId: async () => "legacy-univ",
      resolveGoogleUniversityId: UNIVERSITY_RESOLVER,
      resolveAdminUnknownAccountSignupUrl: async () => {
        resolverCalls += 1;
        return SIGNUP_URL;
      },
      getUserByAccount: async () => null,
      getUserByEmail: async () => null,
      ...overrides,
    });
    const signIn = options.callbacks?.signIn;
    assert.ok(signIn);
    const result = await signIn({
      user: { id: "google-unknown", email: "unknown-admin@example.com" },
      account: { provider: "google", providerAccountId: "acc-google-unknown", type: "oauth" },
      profile: { email: "unknown-admin@example.com", email_verified: true },
    });
    return { result, resolverCalls, deletes: fake.deletes, warnings: warnCapture.messages };
  } finally {
    warnCapture.restore();
    Object.assign(googleAuthContexts, originalMethods);
  }
}

test("connexion d'université, compte Google inconnu : page d'inscription, contexte Google supprimé", async () => {
  const run = await runSignIn();
  assert.equal(run.result, SIGNUP_URL);
  assert.equal(run.resolverCalls, 1);
  assert.deepEqual(run.deletes, ["admin:acc-google-unknown"]);
});

test("connexion sup-admin, compte Google inconnu : page d'erreur, jamais l'inscription d'université", async () => {
  const run = await runSignIn({ resolveGoogleUniversityId: SUPER_LOGIN_RESOLVER });
  assert.equal(run.result, AUTH_ADMIN_GOOGLE_ERROR_PATH);
  assert.equal(run.resolverCalls, 0);
  assert.deepEqual(run.deletes, ["admin:acc-google-unknown"]);
  assert.deepEqual(run.warnings, [JSON.stringify({ code: "google_super_user_not_found" })]);
});

test("compte Google inconnu sans adresse d'inscription (absente, nulle, vide ou en erreur) : page d'erreur", async () => {
  for (const resolver of [
    undefined,
    async () => null,
    async () => "",
    async () => { throw new Error("adresse indisponible"); },
  ]) {
    const run = await runSignIn({ resolveAdminUnknownAccountSignupUrl: resolver });
    assert.equal(run.result, AUTH_ADMIN_GOOGLE_ERROR_PATH);
  }
});

test("compte existant refusé (étudiant, chef) : page d'erreur, jamais la page d'inscription", async () => {
  const student = {
    id: "user-student",
    name: "Student",
    email: "unknown-admin@example.com",
    emailVerified: new Date(),
    image: null,
    role: "student",
    universityId: "univ-1",
  };
  // Compte lié : aucune requête en base (la branche « e-mail seul » lit la table accounts).
  const studentRun = await runSignIn({ getUserByAccount: async () => student });
  assert.equal(studentRun.result, AUTH_ADMIN_GOOGLE_ERROR_PATH);
  assert.equal(studentRun.resolverCalls, 0);

  const chief = { ...student, id: "user-chief", role: "super_admin", universityId: null };
  const chiefRun = await runSignIn({ resolveGoogleUniversityId: SUPER_LOGIN_RESOLVER, getUserByEmail: async () => chief });
  assert.equal(chiefRun.result, AUTH_ADMIN_GOOGLE_ERROR_PATH);
  assert.equal(chiefRun.resolverCalls, 0);
});
