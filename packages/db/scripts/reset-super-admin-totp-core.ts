// Remise à zéro de la 2FA du chef (super_admin), seul compte exclu de l'interface.
// Aperçu en lecture seule par défaut ; écriture seulement avec --apply, en une transaction.

export type ResetSuperAdminTotpStatus =
  | "super_admin_not_found"
  | "super_admin_not_unique"
  | "no_totp"
  | "dry_run_ready"
  | "reset";

export type ResetSuperAdminTotpResult = {
  status: ResetSuperAdminTotpStatus;
  totpStatus: "none" | "pending" | "enabled" | "unknown";
  recoveryCodeCount: number;
  sessionCount: number;
};

type QueryRow = Record<string, unknown>;

export type ResetSuperAdminTotpClient = {
  query(
    statement: string,
    values?: Array<string | Date>,
  ): Promise<{ rows: QueryRow[]; rowCount: number | null }>;
  release(): void;
};

export const SUPER_ADMIN_TOTP_RESET_AUDIT_RETENTION_MONTHS = 12;

/** Seul argument admis : --apply (au plus une fois). */
export function parseResetSuperAdminTotpArguments(args: string[]): { apply: boolean } | null {
  if (args.some((arg) => arg !== "--apply")) return null;
  if (args.length > 1) return null;
  return { apply: args.length === 1 };
}

function addUtcMonths(date: Date, months: number): Date {
  const result = new Date(date.getTime());
  result.setUTCMonth(result.getUTCMonth() + months);
  return result;
}

function readCount(row: QueryRow | undefined): number {
  const value = Number(row?.count);
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("INVALID_COUNT_ROW");
  return value;
}

export async function runResetSuperAdminTotp({
  apply,
  connect,
  now = new Date(),
}: {
  apply: boolean;
  connect: () => Promise<ResetSuperAdminTotpClient>;
  now?: Date;
}): Promise<ResetSuperAdminTotpResult> {
  let client: ResetSuperAdminTotpClient | undefined;
  let transactionOpen = false;
  const lock = apply ? " FOR UPDATE" : "";

  const finish = async (result: ResetSuperAdminTotpResult, commit: boolean) => {
    await client?.query(commit ? "COMMIT" : "ROLLBACK");
    transactionOpen = false;
    return result;
  };

  try {
    client = await connect();
    await client.query(apply ? "BEGIN" : "BEGIN READ ONLY");
    transactionOpen = true;

    const users = await client.query(
      `SELECT id, email, role
       FROM users
       WHERE role = 'super_admin'
         AND revoked_at IS NULL
       LIMIT 2${lock}`,
    );
    const empty = { totpStatus: "unknown" as const, recoveryCodeCount: 0, sessionCount: 0 };
    if (users.rows.length === 0) return finish({ status: "super_admin_not_found", ...empty }, !apply);
    if (users.rows.length !== 1) return finish({ status: "super_admin_not_unique", ...empty }, !apply);

    const user = users.rows[0];
    if (typeof user.id !== "string" || typeof user.email !== "string" || user.email.length === 0 || user.role !== "super_admin") {
      throw new Error("INVALID_USER_ROW");
    }

    const totp = await client.query(
      `SELECT enabled_at
       FROM admin_totp
       WHERE user_id = $1${lock}`,
      [user.id],
    );
    const recoveryCodes = await client.query(
      "SELECT count(*)::int AS count FROM admin_totp_recovery_codes WHERE user_id = $1",
      [user.id],
    );
    const sessions = await client.query(
      "SELECT count(*)::int AS count FROM sessions WHERE user_id = $1",
      [user.id],
    );
    const counts = {
      totpStatus: totp.rows.length === 0 ? "none" as const : totp.rows[0].enabled_at === null ? "pending" as const : "enabled" as const,
      recoveryCodeCount: readCount(recoveryCodes.rows[0]),
      sessionCount: readCount(sessions.rows[0]),
    };

    if (totp.rows.length === 0) return finish({ status: "no_totp", ...counts }, !apply);
    if (!apply) return finish({ status: "dry_run_ready", ...counts }, true);

    await client.query("DELETE FROM admin_totp_recovery_codes WHERE user_id = $1", [user.id]);
    const deletedTotp = await client.query(
      "DELETE FROM admin_totp WHERE user_id = $1 RETURNING user_id",
      [user.id],
    );
    if (deletedTotp.rows.length !== 1) throw new Error("DELETE_COUNT_MISMATCH");
    await client.query("DELETE FROM sessions WHERE user_id = $1", [user.id]);

    const audit = await client.query(
      `INSERT INTO admin_totp_reset_audit
         (target_user_id, actor_user_id, target_email, actor_email, target_role, actor_role, source, created_at, expires_at)
       VALUES ($1, NULL, $2, NULL, 'super_admin', NULL, 'script', $3, $4)
       RETURNING id`,
      [user.id, user.email, now, addUtcMonths(now, SUPER_ADMIN_TOTP_RESET_AUDIT_RETENTION_MONTHS)],
    );
    if (audit.rows.length !== 1) throw new Error("AUDIT_INSERT_FAILED");

    return finish({ status: "reset", ...counts }, true);
  } catch (error) {
    if (transactionOpen) {
      try {
        await client?.query("ROLLBACK");
      } catch {
        throw new Error("ROLLBACK_FAILED");
      }
    }
    throw error;
  } finally {
    client?.release();
  }
}
