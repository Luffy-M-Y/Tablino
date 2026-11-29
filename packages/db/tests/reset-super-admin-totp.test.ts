import assert from "node:assert/strict";
import test from "node:test";
import {
  parseResetSuperAdminTotpArguments,
  runResetSuperAdminTotp,
  type ResetSuperAdminTotpClient,
} from "../scripts/reset-super-admin-totp-core";

type MockState = {
  userRows?: Record<string, unknown>[];
  totpRows?: Record<string, unknown>[];
  recoveryCount?: unknown;
  sessionCount?: unknown;
  deletedTotpRows?: Record<string, unknown>[];
  auditRows?: Record<string, unknown>[];
  failRollback?: boolean;
};

const NOW = new Date("2026-11-28T10:00:00.000Z");
const chief = { id: "chief-id", email: "chief@tablino.test", role: "super_admin" };

function createMockClient(state: MockState) {
  const statements: Array<{ statement: string; values?: Array<string | Date> }> = [];
  let released = false;
  const client: ResetSuperAdminTotpClient = {
    async query(statement, values) {
      statements.push({ statement, values });
      if (statement.startsWith("SELECT id, email, role")) {
        const rows = state.userRows ?? [chief];
        return { rows, rowCount: rows.length };
      }
      if (statement.startsWith("SELECT enabled_at")) {
        const rows = state.totpRows ?? [{ enabled_at: NOW }];
        return { rows, rowCount: rows.length };
      }
      if (statement.includes("FROM admin_totp_recovery_codes WHERE")) {
        return { rows: [{ count: state.recoveryCount ?? 10 }], rowCount: 1 };
      }
      if (statement.includes("FROM sessions WHERE")) {
        return { rows: [{ count: state.sessionCount ?? 2 }], rowCount: 1 };
      }
      if (statement.startsWith("DELETE FROM admin_totp WHERE")) {
        const rows = state.deletedTotpRows ?? [{ user_id: "chief-id" }];
        return { rows, rowCount: rows.length };
      }
      if (statement.startsWith("INSERT INTO admin_totp_reset_audit")) {
        const rows = state.auditRows ?? [{ id: "audit-1" }];
        return { rows, rowCount: rows.length };
      }
      if (statement === "ROLLBACK" && state.failRollback) throw new Error("rollback failure");
      return { rows: [], rowCount: null };
    },
    release() {
      released = true;
    },
  };
  return {
    client,
    statements,
    get released() {
      return released;
    },
  };
}

function writes(statements: Array<{ statement: string }>) {
  return statements
    .map(({ statement }) => statement)
    .filter((statement) => /^(DELETE|INSERT|UPDATE)/.test(statement));
}

test("parseResetSuperAdminTotpArguments : aperçu par défaut, --apply une fois, rien d'autre", () => {
  assert.deepEqual(parseResetSuperAdminTotpArguments([]), { apply: false });
  assert.deepEqual(parseResetSuperAdminTotpArguments(["--apply"]), { apply: true });
  assert.equal(parseResetSuperAdminTotpArguments(["--apply", "--apply"]), null);
  assert.equal(parseResetSuperAdminTotpArguments(["chief@tablino.test"]), null);
  assert.equal(parseResetSuperAdminTotpArguments(["--force"]), null);
});

test("aperçu : transaction en lecture seule, aucun verrou, aucune écriture", async () => {
  const mock = createMockClient({});
  const result = await runResetSuperAdminTotp({ apply: false, connect: async () => mock.client, now: NOW });
  assert.deepEqual(result, { status: "dry_run_ready", totpStatus: "enabled", recoveryCodeCount: 10, sessionCount: 2 });
  assert.equal(mock.statements[0].statement, "BEGIN READ ONLY");
  assert.equal(mock.statements.at(-1)?.statement, "COMMIT");
  assert.ok(mock.statements.every(({ statement }) => !statement.includes("FOR UPDATE")));
  assert.deepEqual(writes(mock.statements), []);
  assert.equal(mock.released, true);
});

test("--apply : verrous, suppression codes, 2FA, sessions, journal script, puis COMMIT", async () => {
  const mock = createMockClient({ totpRows: [{ enabled_at: null }] });
  const result = await runResetSuperAdminTotp({ apply: true, connect: async () => mock.client, now: NOW });
  assert.deepEqual(result, { status: "reset", totpStatus: "pending", recoveryCodeCount: 10, sessionCount: 2 });
  assert.equal(mock.statements[0].statement, "BEGIN");
  assert.ok(mock.statements[1].statement.includes("FOR UPDATE"));
  assert.ok(mock.statements[2].statement.includes("FOR UPDATE"));
  const writeStatements = writes(mock.statements);
  assert.equal(writeStatements.length, 4);
  assert.ok(writeStatements[0].startsWith("DELETE FROM admin_totp_recovery_codes WHERE user_id = $1"));
  assert.ok(writeStatements[1].startsWith("DELETE FROM admin_totp WHERE user_id = $1"));
  assert.ok(writeStatements[2].startsWith("DELETE FROM sessions WHERE user_id = $1"));
  assert.ok(writeStatements[3].startsWith("INSERT INTO admin_totp_reset_audit"));
  const insert = mock.statements.find(({ statement }) => statement.startsWith("INSERT"));
  assert.ok(insert?.statement.includes("'script'"));
  assert.deepEqual(insert?.values, ["chief-id", "chief@tablino.test", NOW, new Date("2027-11-28T10:00:00.000Z")]);
  for (const statement of mock.statements.filter(({ statement }) => statement.startsWith("DELETE"))) {
    assert.deepEqual(statement.values, ["chief-id"]);
  }
  assert.equal(mock.statements.at(-1)?.statement, "COMMIT");
  assert.equal(mock.released, true);
});

test("chef absent ou non unique : aucune écriture, ROLLBACK en --apply", async () => {
  const cases: Array<[Record<string, unknown>[], string]> = [
    [[], "super_admin_not_found"],
    [[chief, { ...chief, id: "other" }], "super_admin_not_unique"],
  ];
  for (const [userRows, status] of cases) {
    const mock = createMockClient({ userRows });
    const result = await runResetSuperAdminTotp({ apply: true, connect: async () => mock.client, now: NOW });
    assert.equal(result.status, status);
    assert.deepEqual(writes(mock.statements), []);
    assert.equal(mock.statements.at(-1)?.statement, "ROLLBACK");
  }
});

test("aucune 2FA : rien à remettre à zéro, aucune écriture", async () => {
  const mock = createMockClient({ totpRows: [], recoveryCount: 0 });
  const result = await runResetSuperAdminTotp({ apply: true, connect: async () => mock.client, now: NOW });
  assert.deepEqual(result, { status: "no_totp", totpStatus: "none", recoveryCodeCount: 0, sessionCount: 2 });
  assert.deepEqual(writes(mock.statements), []);
  assert.equal(mock.statements.at(-1)?.statement, "ROLLBACK");
});

test("ligne utilisateur ou compteur invalide : erreur, ROLLBACK, aucune écriture", async () => {
  for (const state of [{ userRows: [{ ...chief, email: "" }] }, { userRows: [{ ...chief, role: "student" }] }, { sessionCount: "x" }]) {
    const mock = createMockClient(state);
    await assert.rejects(runResetSuperAdminTotp({ apply: true, connect: async () => mock.client, now: NOW }));
    assert.deepEqual(writes(mock.statements), []);
    assert.equal(mock.statements.at(-1)?.statement, "ROLLBACK");
    assert.equal(mock.released, true);
  }
});

test("2FA non supprimée ou journal non écrit : erreur et ROLLBACK", async () => {
  const failures: Array<[MockState, string]> = [
    [{ deletedTotpRows: [] }, "DELETE_COUNT_MISMATCH"],
    [{ auditRows: [] }, "AUDIT_INSERT_FAILED"],
  ];
  for (const [state, message] of failures) {
    const mock = createMockClient(state);
    await assert.rejects(runResetSuperAdminTotp({ apply: true, connect: async () => mock.client, now: NOW }), { message });
    assert.equal(mock.statements.at(-1)?.statement, "ROLLBACK");
    assert.ok(!mock.statements.some(({ statement }) => statement === "COMMIT"));
  }
});

test("échec du ROLLBACK signalé", async () => {
  const mock = createMockClient({ auditRows: [], failRollback: true });
  await assert.rejects(runResetSuperAdminTotp({ apply: true, connect: async () => mock.client, now: NOW }), { message: "ROLLBACK_FAILED" });
  assert.equal(mock.released, true);
});
