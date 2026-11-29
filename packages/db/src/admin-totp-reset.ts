import { and, asc, eq, inArray, isNull, lte } from "drizzle-orm";
import type { db as sharedDb } from "./client";
import * as schema from "./schema";

type AdminTotpResetDatabase = typeof sharedDb;

async function resolveDatabase(database?: AdminTotpResetDatabase): Promise<AdminTotpResetDatabase> {
  return database ?? (await import("./client")).db;
}

export const ADMIN_TOTP_RESET_AUDIT_RETENTION_MONTHS = 12;

// Comptes dont le super admin peut remettre la 2FA à zéro (jamais le chef : script seulement).
const RESETTABLE_ROLES = ["super_admin_editor", "super_admin_lector", "university_admin"] as const;
export type AdminTotpResetTargetRole = (typeof RESETTABLE_ROLES)[number];

function addUtcMonths(date: Date, months: number): Date {
  const result = new Date(date.getTime());
  result.setUTCMonth(result.getUTCMonth() + months);
  return result;
}

function readId(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function isResettableRole(role: unknown): role is AdminTotpResetTargetRole {
  return typeof role === "string" && (RESETTABLE_ROLES as readonly string[]).includes(role);
}

export type AdminTotpResetTargetRow = {
  id: string;
  email: string;
  role: AdminTotpResetTargetRole;
  universityName: string | null;
  totpStatus: "none" | "pending" | "enabled";
};

/** Admins non révoqués (éditeurs, lecteurs, admins d'université) avec l'état de leur 2FA. */
export async function listAdminTotpResetTargets(
  database?: AdminTotpResetDatabase,
): Promise<AdminTotpResetTargetRow[]> {
  const rows = await (await resolveDatabase(database))
    .select({
      id: schema.users.id,
      email: schema.users.email,
      role: schema.users.role,
      revokedAt: schema.users.revokedAt,
      universityName: schema.universities.name,
      totpUserId: schema.adminTotp.userId,
      enabledAt: schema.adminTotp.enabledAt,
    })
    .from(schema.users)
    .leftJoin(schema.universities, eq(schema.universities.id, schema.users.universityId))
    .leftJoin(schema.adminTotp, eq(schema.adminTotp.userId, schema.users.id))
    .where(and(inArray(schema.users.role, [...RESETTABLE_ROLES]), isNull(schema.users.revokedAt)))
    .orderBy(asc(schema.users.role), asc(schema.users.email));

  // Filtre en JS aussi (le harnais de test n'exécute pas le where).
  return rows
    .filter((row) => isResettableRole(row.role) && row.revokedAt === null)
    .map((row) => ({
      id: row.id,
      email: row.email,
      role: row.role as AdminTotpResetTargetRole,
      universityName: row.universityName ?? null,
      totpStatus: row.totpUserId === null ? "none" : row.enabledAt === null ? "pending" : "enabled",
    }));
}

export type ResetAdminTotpFailureReason =
  | "invalid_input"
  | "self_reset"
  | "not_allowed"
  | "target_not_found"
  | "target_revoked"
  | "target_not_allowed"
  | "not_enrolled";

export type ResetAdminTotpResult =
  | { ok: true; auditId: string }
  | { ok: false; reason: ResetAdminTotpFailureReason };

/**
 * Remise à zéro de la 2FA d'un admin par le super admin (son code a été vérifié par l'appelant).
 * Une transaction : codes de secours, 2FA et sessions de la cible supprimés, journal écrit.
 */
export async function resetAdminTotp(
  input: { actorId: string; targetId: string },
  database?: AdminTotpResetDatabase,
  now = new Date(),
): Promise<ResetAdminTotpResult> {
  const actorId = readId(input?.actorId);
  const targetId = readId(input?.targetId);
  if (actorId === null || targetId === null) return { ok: false, reason: "invalid_input" };
  if (actorId === targetId) return { ok: false, reason: "self_reset" };

  return (await resolveDatabase(database)).transaction(async (tx) => {
    const actors = await tx
      .select({
        id: schema.users.id,
        email: schema.users.email,
        role: schema.users.role,
        revokedAt: schema.users.revokedAt,
      })
      .from(schema.users)
      .where(eq(schema.users.id, actorId))
      .for("update")
      .limit(1);
    const actor = actors[0];
    if (!actor || actor.role !== "super_admin" || actor.revokedAt !== null || !actor.email) {
      return { ok: false, reason: "not_allowed" };
    }

    const targets = await tx
      .select({
        id: schema.users.id,
        email: schema.users.email,
        role: schema.users.role,
        revokedAt: schema.users.revokedAt,
      })
      .from(schema.users)
      .where(eq(schema.users.id, targetId))
      .for("update")
      .limit(1);
    const target = targets[0];
    if (!target) return { ok: false, reason: "target_not_found" };
    if (target.id === actor.id) return { ok: false, reason: "self_reset" };
    if (target.revokedAt !== null) return { ok: false, reason: "target_revoked" };
    if (!isResettableRole(target.role) || !target.email) return { ok: false, reason: "target_not_allowed" };

    const totpRows = await tx
      .select({ userId: schema.adminTotp.userId })
      .from(schema.adminTotp)
      .where(eq(schema.adminTotp.userId, targetId))
      .for("update")
      .limit(1);
    if (totpRows.length === 0) return { ok: false, reason: "not_enrolled" };

    await tx.delete(schema.adminTotpRecoveryCodes).where(eq(schema.adminTotpRecoveryCodes.userId, targetId));
    await tx.delete(schema.adminTotp).where(eq(schema.adminTotp.userId, targetId));
    await tx.delete(schema.sessions).where(eq(schema.sessions.userId, targetId));

    const audits = await tx
      .insert(schema.adminTotpResetAudit)
      .values({
        targetUserId: target.id,
        actorUserId: actor.id,
        targetEmail: target.email,
        actorEmail: actor.email,
        targetRole: target.role,
        actorRole: actor.role,
        source: "admin",
        createdAt: now,
        expiresAt: addUtcMonths(now, ADMIN_TOTP_RESET_AUDIT_RETENTION_MONTHS),
      })
      .returning({ id: schema.adminTotpResetAudit.id });
    if (audits.length === 0) throw new Error("Échec d’écriture du journal de remise à zéro.");

    return { ok: true, auditId: audits[0].id };
  });
}

/** Supprime les lignes du journal arrivées à expiration (à appeler par le futur planificateur). */
export async function purgeExpiredAdminTotpResetAudit(
  now = new Date(),
  database?: AdminTotpResetDatabase,
): Promise<void> {
  await (await resolveDatabase(database))
    .delete(schema.adminTotpResetAudit)
    .where(lte(schema.adminTotpResetAudit.expiresAt, now));
}
