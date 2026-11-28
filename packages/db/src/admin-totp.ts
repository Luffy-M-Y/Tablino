import { and, eq, isNotNull, isNull, lt, or } from "drizzle-orm";
import type { db as sharedDb } from "./client";
import * as schema from "./schema";

type AdminTotpDatabase = typeof sharedDb;

async function resolveDatabase(database?: AdminTotpDatabase): Promise<AdminTotpDatabase> {
  return database ?? (await import("./client")).db;
}

const ADMIN_ROLES: readonly string[] = [
  "super_admin",
  "super_admin_editor",
  "super_admin_lector",
  "university_admin",
];

function readId(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

// Codes de secours : 10 empreintes SHA-256 distinctes (le code en clair n'est jamais stocké).
const RECOVERY_CODE_COUNT = 10;
const RECOVERY_CODE_HASH = /^[0-9a-f]{64}$/;

function readRecoveryCodeHash(value: unknown): string | null {
  return typeof value === "string" && RECOVERY_CODE_HASH.test(value) ? value : null;
}

function readRecoveryCodeHashes(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length !== RECOVERY_CODE_COUNT) return null;
  const hashes = value.map(readRecoveryCodeHash);
  if (hashes.some((hash) => hash === null)) return null;
  if (new Set(hashes).size !== hashes.length) return null;
  return hashes as string[];
}

// Contrôle en JS (le harnais de test n'exécute pas le where) : admin non révoqué.
function isActiveAdmin(row: { role: string; revokedAt: Date | null } | undefined): boolean {
  return Boolean(row && ADMIN_ROLES.includes(row.role) && row.revokedAt === null);
}

export type AdminTotpState =
  | { ok: true; status: "none"; email: string | null }
  | { ok: true; status: "pending"; email: string | null; secretEncrypted: string }
  | { ok: true; status: "enabled"; email: string | null }
  | { ok: false; reason: "invalid_input" | "not_authorized" };

/** État de la 2FA d'un admin : aucune, activation en cours (secret chiffré) ou active. */
export async function getAdminTotpState(
  input: { userId: string },
  database?: AdminTotpDatabase,
): Promise<AdminTotpState> {
  const userId = readId(input?.userId);
  if (userId === null) return { ok: false, reason: "invalid_input" };

  const db = await resolveDatabase(database);
  const users = await db
    .select({ role: schema.users.role, revokedAt: schema.users.revokedAt, email: schema.users.email })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);
  const user = users[0];
  if (!isActiveAdmin(user)) return { ok: false, reason: "not_authorized" };

  const rows = await db
    .select({ secretEncrypted: schema.adminTotp.secretEncrypted, enabledAt: schema.adminTotp.enabledAt })
    .from(schema.adminTotp)
    .where(eq(schema.adminTotp.userId, userId))
    .limit(1);
  const row = rows[0];
  const email = user.email || null;
  if (!row) return { ok: true, status: "none", email };
  if (row.enabledAt !== null) return { ok: true, status: "enabled", email };
  return { ok: true, status: "pending", email, secretEncrypted: row.secretEncrypted };
}

export type StartAdminTotpEnrollmentResult =
  | { ok: true }
  | { ok: false; reason: "invalid_input" | "not_authorized" | "already_enabled" };

/**
 * Lance (ou relance) l'activation : enregistre un nouveau secret chiffré, enabledAt nul.
 * Une 2FA déjà active n'est jamais remplacée.
 */
export async function startAdminTotpEnrollment(
  input: { userId: string; secretEncrypted: string },
  database?: AdminTotpDatabase,
  now = new Date(),
): Promise<StartAdminTotpEnrollmentResult> {
  const userId = readId(input?.userId);
  const secretEncrypted = readId(input?.secretEncrypted);
  if (userId === null || secretEncrypted === null) return { ok: false, reason: "invalid_input" };

  return (await resolveDatabase(database)).transaction(async (tx) => {
    const users = await tx
      .select({ role: schema.users.role, revokedAt: schema.users.revokedAt })
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .for("update")
      .limit(1);
    if (!isActiveAdmin(users[0])) return { ok: false, reason: "not_authorized" };

    const saved = await tx
      .insert(schema.adminTotp)
      .values({ userId, secretEncrypted, enabledAt: null, lastUsedStep: null, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({
        target: schema.adminTotp.userId,
        set: { secretEncrypted, lastUsedStep: null, updatedAt: now },
        setWhere: isNull(schema.adminTotp.enabledAt),
      })
      .returning({ userId: schema.adminTotp.userId });
    if (saved.length === 0) return { ok: false, reason: "already_enabled" };
    return { ok: true };
  });
}

export type ConfirmAdminTotpEnrollmentResult =
  | { ok: true }
  | { ok: false; reason: "invalid_input" | "not_authorized" | "not_pending" };

/**
 * Termine l'activation après vérification du code par l'appelant.
 * Le secret doit être celui qui a servi à la vérification, encore en attente.
 */
export async function confirmAdminTotpEnrollment(
  input: { userId: string; secretEncrypted: string; step: number; recoveryCodeHashes?: string[] },
  database?: AdminTotpDatabase,
  now = new Date(),
): Promise<ConfirmAdminTotpEnrollmentResult> {
  const userId = readId(input?.userId);
  const secretEncrypted = readId(input?.secretEncrypted);
  const step = input?.step;
  if (userId === null || secretEncrypted === null || !Number.isSafeInteger(step) || step < 0) {
    return { ok: false, reason: "invalid_input" };
  }
  const recoveryCodeHashes = input.recoveryCodeHashes === undefined
    ? null
    : readRecoveryCodeHashes(input.recoveryCodeHashes);
  if (input.recoveryCodeHashes !== undefined && recoveryCodeHashes === null) {
    return { ok: false, reason: "invalid_input" };
  }

  return (await resolveDatabase(database)).transaction(async (tx) => {
    const users = await tx
      .select({ role: schema.users.role, revokedAt: schema.users.revokedAt })
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .for("update")
      .limit(1);
    if (!isActiveAdmin(users[0])) return { ok: false, reason: "not_authorized" };

    const updated = await tx
      .update(schema.adminTotp)
      .set({ enabledAt: now, lastUsedStep: step, updatedAt: now })
      .where(and(
        eq(schema.adminTotp.userId, userId),
        eq(schema.adminTotp.secretEncrypted, secretEncrypted),
        isNull(schema.adminTotp.enabledAt),
      ))
      .returning({ userId: schema.adminTotp.userId });
    if (updated.length === 0) return { ok: false, reason: "not_pending" };
    // Même transaction : la 2FA n'est jamais active sans ses codes de secours.
    if (recoveryCodeHashes !== null) await writeRecoveryCodes(tx, userId, recoveryCodeHashes, now);
    return { ok: true };
  });
}

type AdminTotpTransaction = Parameters<Parameters<AdminTotpDatabase["transaction"]>[0]>[0];

async function writeRecoveryCodes(
  tx: AdminTotpTransaction,
  userId: string,
  codeHashes: string[],
  now: Date,
): Promise<void> {
  await tx.delete(schema.adminTotpRecoveryCodes).where(eq(schema.adminTotpRecoveryCodes.userId, userId));
  await tx
    .insert(schema.adminTotpRecoveryCodes)
    .values(codeHashes.map((codeHash) => ({ userId, codeHash, usedAt: null, createdAt: now })));
}

export type ReplaceAdminTotpRecoveryCodesResult =
  | { ok: true }
  | { ok: false; reason: "invalid_input" | "not_authorized" | "not_enabled" };

/**
 * Remplace les codes de secours d'une 2FA active (les anciens, utilisés ou non, sont supprimés).
 * L'appelant a vérifié un code TOTP ou un code de secours juste avant.
 */
export async function replaceAdminTotpRecoveryCodes(
  input: { userId: string; codeHashes: string[] },
  database?: AdminTotpDatabase,
  now = new Date(),
): Promise<ReplaceAdminTotpRecoveryCodesResult> {
  const userId = readId(input?.userId);
  const codeHashes = readRecoveryCodeHashes(input?.codeHashes);
  if (userId === null || codeHashes === null) return { ok: false, reason: "invalid_input" };

  return (await resolveDatabase(database)).transaction(async (tx) => {
    const users = await tx
      .select({ role: schema.users.role, revokedAt: schema.users.revokedAt })
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .for("update")
      .limit(1);
    if (!isActiveAdmin(users[0])) return { ok: false, reason: "not_authorized" };

    const totpRows = await tx
      .select({ enabledAt: schema.adminTotp.enabledAt })
      .from(schema.adminTotp)
      .where(eq(schema.adminTotp.userId, userId))
      .for("update")
      .limit(1);
    if (!totpRows[0] || totpRows[0].enabledAt === null) return { ok: false, reason: "not_enabled" };

    await writeRecoveryCodes(tx, userId, codeHashes, now);
    return { ok: true };
  });
}

export type ConsumeAdminTotpRecoveryCodeResult =
  | { ok: true }
  | { ok: false; reason: "invalid_input" | "not_authorized" | "not_enabled" | "invalid_code" };

/**
 * Utilise un code de secours (usage unique) : UPDATE conditionnel used_at IS NULL,
 * seulement pour une 2FA active.
 */
export async function consumeAdminTotpRecoveryCode(
  input: { userId: string; codeHash: string },
  database?: AdminTotpDatabase,
  now = new Date(),
): Promise<ConsumeAdminTotpRecoveryCodeResult> {
  const userId = readId(input?.userId);
  const codeHash = readRecoveryCodeHash(input?.codeHash);
  if (userId === null || codeHash === null) return { ok: false, reason: "invalid_input" };

  return (await resolveDatabase(database)).transaction(async (tx) => {
    const users = await tx
      .select({ role: schema.users.role, revokedAt: schema.users.revokedAt })
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .for("update")
      .limit(1);
    if (!isActiveAdmin(users[0])) return { ok: false, reason: "not_authorized" };

    const totpRows = await tx
      .select({ enabledAt: schema.adminTotp.enabledAt })
      .from(schema.adminTotp)
      .where(eq(schema.adminTotp.userId, userId))
      .limit(1);
    if (!totpRows[0] || totpRows[0].enabledAt === null) return { ok: false, reason: "not_enabled" };

    const used = await tx
      .update(schema.adminTotpRecoveryCodes)
      .set({ usedAt: now })
      .where(and(
        eq(schema.adminTotpRecoveryCodes.userId, userId),
        eq(schema.adminTotpRecoveryCodes.codeHash, codeHash),
        isNull(schema.adminTotpRecoveryCodes.usedAt),
      ))
      .returning({ id: schema.adminTotpRecoveryCodes.id });
    if (used.length === 0) return { ok: false, reason: "invalid_code" };
    return { ok: true };
  });
}

/** Nombre de codes de secours encore utilisables (affichage sur /securite). */
export async function countUnusedAdminTotpRecoveryCodes(
  input: { userId: string },
  database?: AdminTotpDatabase,
): Promise<number> {
  const userId = readId(input?.userId);
  if (userId === null) return 0;
  const rows = await (await resolveDatabase(database))
    .select({ id: schema.adminTotpRecoveryCodes.id })
    .from(schema.adminTotpRecoveryCodes)
    .where(and(
      eq(schema.adminTotpRecoveryCodes.userId, userId),
      isNull(schema.adminTotpRecoveryCodes.usedAt),
    ))
    .limit(RECOVERY_CODE_COUNT);
  return rows.length;
}

export type AdminTotpLoginState =
  | { ok: true; status: "none" }
  | { ok: true; status: "pending"; secretEncrypted: string }
  | { ok: true; status: "enabled"; secretEncrypted: string; lastUsedStep: number | null }
  | { ok: false; reason: "invalid_input" | "not_authorized" };

/** État 2FA lu à la connexion (avant toute session) : secret chiffré et dernier pas utilisé. */
export async function getAdminTotpLoginState(
  input: { userId: string },
  database?: AdminTotpDatabase,
): Promise<AdminTotpLoginState> {
  const userId = readId(input?.userId);
  if (userId === null) return { ok: false, reason: "invalid_input" };

  const db = await resolveDatabase(database);
  const users = await db
    .select({ role: schema.users.role, revokedAt: schema.users.revokedAt })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);
  if (!isActiveAdmin(users[0])) return { ok: false, reason: "not_authorized" };

  const rows = await db
    .select({
      secretEncrypted: schema.adminTotp.secretEncrypted,
      enabledAt: schema.adminTotp.enabledAt,
      lastUsedStep: schema.adminTotp.lastUsedStep,
    })
    .from(schema.adminTotp)
    .where(eq(schema.adminTotp.userId, userId))
    .limit(1);
  const row = rows[0];
  if (!row) return { ok: true, status: "none" };
  if (row.enabledAt === null) return { ok: true, status: "pending", secretEncrypted: row.secretEncrypted };
  return { ok: true, status: "enabled", secretEncrypted: row.secretEncrypted, lastUsedStep: row.lastUsedStep ?? null };
}

export type RecordAdminTotpLoginResult =
  | { ok: true }
  | { ok: false; reason: "invalid_input" | "not_authorized" | "replayed" };

/**
 * Anti-rejeu en base : enregistre le pas du code accepté seulement s'il est plus récent
 * que le dernier (UPDATE conditionnel), pour une 2FA active et le même secret.
 */
export async function recordAdminTotpLogin(
  input: { userId: string; secretEncrypted: string; step: number },
  database?: AdminTotpDatabase,
  now = new Date(),
): Promise<RecordAdminTotpLoginResult> {
  const userId = readId(input?.userId);
  const secretEncrypted = readId(input?.secretEncrypted);
  const step = input?.step;
  if (userId === null || secretEncrypted === null || !Number.isSafeInteger(step) || step < 0) {
    return { ok: false, reason: "invalid_input" };
  }

  return (await resolveDatabase(database)).transaction(async (tx) => {
    const users = await tx
      .select({ role: schema.users.role, revokedAt: schema.users.revokedAt })
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .for("update")
      .limit(1);
    if (!isActiveAdmin(users[0])) return { ok: false, reason: "not_authorized" };

    const updated = await tx
      .update(schema.adminTotp)
      .set({ lastUsedStep: step, updatedAt: now })
      .where(and(
        eq(schema.adminTotp.userId, userId),
        eq(schema.adminTotp.secretEncrypted, secretEncrypted),
        isNotNull(schema.adminTotp.enabledAt),
        or(isNull(schema.adminTotp.lastUsedStep), lt(schema.adminTotp.lastUsedStep, step)),
      ))
      .returning({ userId: schema.adminTotp.userId });
    if (updated.length === 0) return { ok: false, reason: "replayed" };
    return { ok: true };
  });
}

// ─── Changement de téléphone ──────────────────────────────────────────────────

export type AdminTotpPhoneChangeState =
  | { ok: true; pendingSecretEncrypted: string | null }
  | { ok: false; reason: "invalid_input" | "not_authorized" | "not_enabled" };

/** Nouveau secret en attente d'un changement de téléphone (2FA active seulement). */
export async function getAdminTotpPhoneChange(
  input: { userId: string },
  database?: AdminTotpDatabase,
): Promise<AdminTotpPhoneChangeState> {
  const userId = readId(input?.userId);
  if (userId === null) return { ok: false, reason: "invalid_input" };

  const db = await resolveDatabase(database);
  const users = await db
    .select({ role: schema.users.role, revokedAt: schema.users.revokedAt })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);
  if (!isActiveAdmin(users[0])) return { ok: false, reason: "not_authorized" };

  const rows = await db
    .select({ enabledAt: schema.adminTotp.enabledAt, pendingSecretEncrypted: schema.adminTotp.pendingSecretEncrypted })
    .from(schema.adminTotp)
    .where(eq(schema.adminTotp.userId, userId))
    .limit(1);
  const row = rows[0];
  if (!row || row.enabledAt === null) return { ok: false, reason: "not_enabled" };
  return { ok: true, pendingSecretEncrypted: row.pendingSecretEncrypted ?? null };
}

export type StartAdminTotpPhoneChangeResult =
  | { ok: true }
  | { ok: false; reason: "invalid_input" | "not_authorized" | "not_enabled" };

/**
 * Enregistre le nouveau secret en attente (remplace un changement non terminé).
 * L'appelant a vérifié un code de l'ancien téléphone ou un code de secours juste avant.
 */
export async function startAdminTotpPhoneChange(
  input: { userId: string; pendingSecretEncrypted: string },
  database?: AdminTotpDatabase,
  now = new Date(),
): Promise<StartAdminTotpPhoneChangeResult> {
  const userId = readId(input?.userId);
  const pendingSecretEncrypted = readId(input?.pendingSecretEncrypted);
  if (userId === null || pendingSecretEncrypted === null) return { ok: false, reason: "invalid_input" };

  return (await resolveDatabase(database)).transaction(async (tx) => {
    const users = await tx
      .select({ role: schema.users.role, revokedAt: schema.users.revokedAt })
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .for("update")
      .limit(1);
    if (!isActiveAdmin(users[0])) return { ok: false, reason: "not_authorized" };

    const updated = await tx
      .update(schema.adminTotp)
      .set({ pendingSecretEncrypted, updatedAt: now })
      .where(and(eq(schema.adminTotp.userId, userId), isNotNull(schema.adminTotp.enabledAt)))
      .returning({ userId: schema.adminTotp.userId });
    if (updated.length === 0) return { ok: false, reason: "not_enabled" };
    return { ok: true };
  });
}

export type ConfirmAdminTotpPhoneChangeResult =
  | { ok: true }
  | { ok: false; reason: "invalid_input" | "not_authorized" | "not_pending" };

/**
 * Termine le changement après vérification d'un code du nouveau téléphone par l'appelant :
 * le secret en attente devient le secret actif, le pas utilisé est mémorisé (anti-rejeu),
 * et 10 nouveaux codes de secours remplacent les anciens dans la même transaction.
 */
export async function confirmAdminTotpPhoneChange(
  input: { userId: string; pendingSecretEncrypted: string; step: number; recoveryCodeHashes: string[] },
  database?: AdminTotpDatabase,
  now = new Date(),
): Promise<ConfirmAdminTotpPhoneChangeResult> {
  const userId = readId(input?.userId);
  const pendingSecretEncrypted = readId(input?.pendingSecretEncrypted);
  const step = input?.step;
  const recoveryCodeHashes = readRecoveryCodeHashes(input?.recoveryCodeHashes);
  if (
    userId === null
    || pendingSecretEncrypted === null
    || !Number.isSafeInteger(step)
    || step < 0
    || recoveryCodeHashes === null
  ) {
    return { ok: false, reason: "invalid_input" };
  }

  return (await resolveDatabase(database)).transaction(async (tx) => {
    const users = await tx
      .select({ role: schema.users.role, revokedAt: schema.users.revokedAt })
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .for("update")
      .limit(1);
    if (!isActiveAdmin(users[0])) return { ok: false, reason: "not_authorized" };

    const updated = await tx
      .update(schema.adminTotp)
      .set({ secretEncrypted: pendingSecretEncrypted, pendingSecretEncrypted: null, lastUsedStep: step, updatedAt: now })
      .where(and(
        eq(schema.adminTotp.userId, userId),
        eq(schema.adminTotp.pendingSecretEncrypted, pendingSecretEncrypted),
        isNotNull(schema.adminTotp.enabledAt),
      ))
      .returning({ userId: schema.adminTotp.userId });
    if (updated.length === 0) return { ok: false, reason: "not_pending" };
    await writeRecoveryCodes(tx, userId, recoveryCodeHashes, now);
    return { ok: true };
  });
}

export type CancelAdminTotpPhoneChangeResult =
  | { ok: true }
  | { ok: false; reason: "invalid_input" | "not_authorized" };

/** Abandonne un changement de téléphone : le secret actif reste inchangé. */
export async function cancelAdminTotpPhoneChange(
  input: { userId: string },
  database?: AdminTotpDatabase,
  now = new Date(),
): Promise<CancelAdminTotpPhoneChangeResult> {
  const userId = readId(input?.userId);
  if (userId === null) return { ok: false, reason: "invalid_input" };

  return (await resolveDatabase(database)).transaction(async (tx) => {
    const users = await tx
      .select({ role: schema.users.role, revokedAt: schema.users.revokedAt })
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .for("update")
      .limit(1);
    if (!isActiveAdmin(users[0])) return { ok: false, reason: "not_authorized" };

    await tx
      .update(schema.adminTotp)
      .set({ pendingSecretEncrypted: null, updatedAt: now })
      .where(eq(schema.adminTotp.userId, userId))
      .returning({ userId: schema.adminTotp.userId });
    return { ok: true };
  });
}
