import { and, eq, isNull } from "drizzle-orm";
import type { db as sharedDb } from "./client";
import * as schema from "./schema";
import { checkRateLimit, recordFailure } from "./auth-attempts";
import { verifyPassword as verifyStoredPassword } from "./password";

type RequestDeletionDatabase = typeof sharedDb;

async function resolveDatabase(database?: RequestDeletionDatabase): Promise<RequestDeletionDatabase> {
  return database ?? (await import("./client")).db;
}

export type DeletePendingUniversityRequestFailureReason =
  | "invalid_input"
  | "not_allowed"
  | "no_password"
  | "invalid_password"
  | "rate_limited"
  | "not_found"
  | "not_pending"
  | "has_data";

export type DeletePendingUniversityRequestResult =
  | { ok: true; deletedAdmins: number }
  | { ok: false; reason: DeletePendingUniversityRequestFailureReason };

export type DeletePendingUniversityRequestDependencies = {
  checkRateLimit: (action: "login", identifier: string) => Promise<{ allowed: boolean }>;
  recordFailure: (action: "login", identifier: string) => Promise<unknown>;
  verifyPassword: (password: string, passwordHash: string) => boolean;
};

const defaultDependencies: DeletePendingUniversityRequestDependencies = {
  checkRateLimit: (action, identifier) => checkRateLimit(action, identifier),
  recordFailure: (action, identifier) => recordFailure(action, identifier),
  verifyPassword: verifyStoredPassword,
};

function isForeignKeyViolation(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 3 && current && typeof current === "object"; depth++) {
    if ((current as { code?: unknown }).code === "23503") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

/**
 * Suppression d'une demande d'université en attente (accord du 29/11/2026) :
 * super admin non révoqué seul, mot de passe exigé (5 essais / 15 min), université `pending`
 * et ses comptes admin d'université supprimés en une transaction. Refus si d'autres données existent.
 */
export async function deletePendingUniversityRequest(
  input: { actorId: string; universityId: string; password: unknown },
  database?: RequestDeletionDatabase,
  dependencies: DeletePendingUniversityRequestDependencies = defaultDependencies,
): Promise<DeletePendingUniversityRequestResult> {
  if (
    typeof input !== "object"
    || input === null
    || typeof input.actorId !== "string"
    || !input.actorId.trim()
    || typeof input.universityId !== "string"
    || !input.universityId.trim()
  ) {
    return { ok: false, reason: "invalid_input" };
  }
  if (typeof input.password !== "string" || input.password.length < 1 || input.password.length > 256) {
    return { ok: false, reason: "invalid_password" };
  }

  const actorId = input.actorId.trim();
  const universityId = input.universityId.trim();
  const password = input.password;
  const dbInstance = await resolveDatabase(database);

  const actors = await dbInstance
    .select({ role: schema.users.role, passwordHash: schema.users.passwordHash })
    .from(schema.users)
    .where(and(eq(schema.users.id, actorId), isNull(schema.users.revokedAt)))
    .limit(1);
  const actor = actors[0];
  if (!actor || actor.role !== "super_admin") return { ok: false, reason: "not_allowed" };
  if (actor.passwordHash === null) return { ok: false, reason: "no_password" };

  const identifier = `university-request-delete:${actorId}`;
  const limit = await dependencies.checkRateLimit("login", identifier);
  if (!limit.allowed) return { ok: false, reason: "rate_limited" };
  if (!dependencies.verifyPassword(password, actor.passwordHash)) {
    await dependencies.recordFailure("login", identifier);
    return { ok: false, reason: "invalid_password" };
  }

  try {
    return await dbInstance.transaction(async (tx) => {
      const universities = await tx
        .select({ id: schema.universities.id, status: schema.universities.status })
        .from(schema.universities)
        .where(eq(schema.universities.id, universityId))
        .for("update")
        .limit(1);
      const university = universities[0];
      if (!university) return { ok: false, reason: "not_found" };
      if (university.status !== "pending") return { ok: false, reason: "not_pending" };

      const members = await tx
        .select({ id: schema.users.id, role: schema.users.role })
        .from(schema.users)
        .where(eq(schema.users.universityId, universityId));
      if (members.some((member) => member.role !== "university_admin")) {
        return { ok: false, reason: "has_data" };
      }

      const deletedAdmins = await tx
        .delete(schema.users)
        .where(and(eq(schema.users.universityId, universityId), eq(schema.users.role, "university_admin")))
        .returning({ id: schema.users.id });

      const deletedUniversities = await tx
        .delete(schema.universities)
        .where(and(eq(schema.universities.id, universityId), eq(schema.universities.status, "pending")))
        .returning({ id: schema.universities.id });
      if (deletedUniversities.length === 0) {
        throw new Error("pending_university_delete_failed");
      }

      return { ok: true, deletedAdmins: deletedAdmins.length };
    });
  } catch (error) {
    if (isForeignKeyViolation(error)) return { ok: false, reason: "has_data" };
    throw error;
  }
}
