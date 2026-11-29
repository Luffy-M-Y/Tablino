import { and, eq, isNull } from "drizzle-orm";
import type { db as sharedDb } from "./client";
import * as schema from "./schema";

type UniversityDashboardDatabase = typeof sharedDb;

async function resolveDatabase(database?: UniversityDashboardDatabase): Promise<UniversityDashboardDatabase> {
  return database ?? (await import("./client")).db;
}

export type SetUniversityDashboardHiddenResult =
  | { ok: true; hidden: boolean }
  | { ok: false; reason: "invalid_input" | "not_authorized" | "not_found" };

/**
 * Corbeille du tableau de bord du siège (accord du 29/11/2026) : retire ou restaure
 * l'affichage d'une université. Réservé au super admin non révoqué. Aucune donnée supprimée.
 */
export async function setUniversityDashboardHidden(
  input: { userId: string; universityId: string; hidden: boolean },
  database?: UniversityDashboardDatabase,
  now = new Date(),
): Promise<SetUniversityDashboardHiddenResult> {
  if (
    typeof input !== "object"
    || input === null
    || typeof input.userId !== "string"
    || !input.userId.trim()
    || typeof input.universityId !== "string"
    || !input.universityId.trim()
    || typeof input.hidden !== "boolean"
  ) {
    return { ok: false, reason: "invalid_input" };
  }

  const userId = input.userId.trim();
  const universityId = input.universityId.trim();
  const hidden = input.hidden;

  return (await resolveDatabase(database)).transaction(async (tx) => {
    const actors = await tx
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(and(
        eq(schema.users.id, userId),
        eq(schema.users.role, "super_admin"),
        isNull(schema.users.revokedAt),
      ))
      .limit(1);
    if (actors.length === 0) return { ok: false, reason: "not_authorized" };

    const updated = await tx
      .update(schema.universities)
      .set({ dashboardHiddenAt: hidden ? now : null })
      .where(eq(schema.universities.id, universityId))
      .returning({ id: schema.universities.id });
    if (updated.length === 0) return { ok: false, reason: "not_found" };

    return { ok: true, hidden };
  });
}
