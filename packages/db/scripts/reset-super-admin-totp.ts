import { openGuardedDatabase } from "./_database-guard";
import {
  parseResetSuperAdminTotpArguments,
  runResetSuperAdminTotp,
} from "./reset-super-admin-totp-core";

// Usage : aperçu sans argument ; écriture avec --apply (après « OK écriture base »).
const STATUS_MESSAGES: Record<string, string> = {
  super_admin_not_found: "CHEF_ABSENT",
  super_admin_not_unique: "CHEF_NON_UNIQUE",
  no_totp: "AUCUNE_2FA",
  dry_run_ready: "REMISE_A_ZERO_SIMULEE",
  reset: "REMISE_A_ZERO_EFFECTUEE",
};

async function main(): Promise<void> {
  if (Object.hasOwn(process.env, "DATABASE_URL")) {
    process.stdout.write("ECHEC DATABASE_URL_PREEXISTANTE\n");
    process.exitCode = 1;
    return;
  }

  const args = parseResetSuperAdminTotpArguments(process.argv.slice(2));
  if (!args) {
    process.stdout.write("ECHEC ARGUMENTS_INVALIDES\n");
    process.exitCode = 1;
    return;
  }

  let database: ReturnType<typeof openGuardedDatabase> | undefined;
  let stage = "garde";
  try {
    database = openGuardedDatabase();
    const pool = database.pool;
    stage = "transaction";
    const result = await runResetSuperAdminTotp({
      apply: args.apply,
      connect: async () => {
        const client = await pool.connect();
        return {
          query: async (statement, values) => {
            const queryResult = await client.query(statement, values);
            return { rows: queryResult.rows, rowCount: queryResult.rowCount };
          },
          release: () => client.release(),
        };
      },
    });

    const mode = args.apply ? "APPLY" : "DRY_RUN";
    process.stdout.write(
      `${mode} RESULT=${STATUS_MESSAGES[result.status]} TOTP=${result.totpStatus}`
      + ` RECOVERY_CODES=${result.recoveryCodeCount} SESSIONS=${result.sessionCount}\n`,
    );
    if (!["dry_run_ready", "reset"].includes(result.status)) process.exitCode = 1;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const code = [
      "ROLLBACK_FAILED",
      "DELETE_COUNT_MISMATCH",
      "AUDIT_INSERT_FAILED",
      "INVALID_USER_ROW",
      "INVALID_COUNT_ROW",
    ].includes(message)
      ? message
      : "DB_OPERATION_FAILED";
    process.stdout.write(`ECHEC REMISE_A_ZERO_2FA ETAPE=${stage} CODE=${code}\n`);
    process.exitCode = 1;
  } finally {
    await database?.pool.end().catch(() => {
      process.stdout.write("ECHEC FERMETURE_POOL\n");
      process.exitCode = 1;
    });
  }
}

void main();
