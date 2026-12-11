import { and, asc, desc, eq, isNotNull, sql } from "drizzle-orm";
import type { db as sharedDb } from "./client";
import * as schema from "./schema";

// Versements faits à la main par le siège (accord du 05/12). Le super admin transfère la somme
// depuis ses comptes Orange Money, Moov Money ou Wave, puis l'enregistre ici. Aucun versement
// enregistré n'est modifié ni supprimé.

type PayoutDatabase = typeof sharedDb;

async function resolveDatabase(database?: PayoutDatabase): Promise<PayoutDatabase> {
  return database ?? (await import("./client")).db;
}

/** Plafond d'un versement : 10 000 000 XOF. */
export const UNIVERSITY_PAYOUT_MAX_XOF = 10_000_000;
/** Tolérance d'horloge sur la date du transfert : 5 minutes dans le futur. */
const TRANSFERRED_AT_TOLERANCE_MS = 5 * 60 * 1000;
/** Référence du SMS de l'opérateur : lettres, chiffres, « . », « _ », « / », « - ». */
const OPERATOR_REFERENCE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]{3,63}$/;

function isHash(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

function toAmount(value: unknown): number {
  const amount = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isSafeInteger(amount) ? amount : Number.NaN;
}

function earnedQuery(database: Pick<PayoutDatabase, "select">, universityId: string) {
  return database
    .select({ total: sql<string>`coalesce(sum(${schema.subscriptions.universityAmount}), 0)` })
    .from(schema.subscriptions)
    .where(and(
      eq(schema.subscriptions.universityId, universityId),
      eq(schema.subscriptions.status, "paid"),
      eq(schema.subscriptions.webhookVerified, true),
      eq(schema.subscriptions.currency, "XOF"),
      isNotNull(schema.subscriptions.universityAmount),
    ));
}

function paidQuery(database: Pick<PayoutDatabase, "select">, universityId: string) {
  return database
    .select({ total: sql<string>`coalesce(sum(${schema.universityPayouts.amountXof}), 0)` })
    .from(schema.universityPayouts)
    .where(eq(schema.universityPayouts.universityId, universityId));
}

export type UniversityPayoutBalance = { earnedXof: number; paidXof: number; dueXof: number };

/** Solde d'une université : parts gagnées, versements faits, reste dû (peut être négatif). */
export async function getUniversityPayoutBalance(
  universityId: string,
  database?: PayoutDatabase,
): Promise<UniversityPayoutBalance | null> {
  if (!universityId) return null;
  const dbInstance = await resolveDatabase(database);
  const [earned] = await earnedQuery(dbInstance, universityId);
  const [paid] = await paidQuery(dbInstance, universityId);
  const earnedXof = toAmount(earned?.total);
  const paidXof = toAmount(paid?.total);
  if (Number.isNaN(earnedXof) || Number.isNaN(paidXof)) return null;
  return { earnedXof, paidXof, dueXof: earnedXof - paidXof };
}

export type UniversityPayoutOverviewRow = {
  universityId: string;
  universityName: string;
  universityAcronym: string | null;
  operator: string;
  holderName: string;
  numberEncrypted: string;
  earnedXof: number;
  paidXof: number;
  dueXof: number;
};

/**
 * Page Versements du siège : chaque université qui a des coordonnées de versement, avec son
 * solde. Le numéro reste chiffré ici ; l'application le déchiffre pour le super admin seul.
 */
export async function listUniversityPayoutOverview(
  database?: PayoutDatabase,
): Promise<UniversityPayoutOverviewRow[]> {
  const dbInstance = await resolveDatabase(database);
  const details = await dbInstance
    .select({
      universityId: schema.universityPayoutDetails.universityId,
      universityName: schema.universities.name,
      universityAcronym: schema.universities.acronym,
      operator: schema.universityPayoutDetails.mobileMoneyOperator,
      holderName: schema.universityPayoutDetails.mobileMoneyHolderName,
      numberEncrypted: schema.universityPayoutDetails.mobileMoneyNumberEncrypted,
    })
    .from(schema.universityPayoutDetails)
    .innerJoin(schema.universities, eq(schema.universities.id, schema.universityPayoutDetails.universityId))
    .orderBy(asc(schema.universities.name));
  const earnedRows = await dbInstance
    .select({
      universityId: schema.subscriptions.universityId,
      total: sql<string>`coalesce(sum(${schema.subscriptions.universityAmount}), 0)`,
    })
    .from(schema.subscriptions)
    .where(and(
      eq(schema.subscriptions.status, "paid"),
      eq(schema.subscriptions.webhookVerified, true),
      eq(schema.subscriptions.currency, "XOF"),
      isNotNull(schema.subscriptions.universityId),
      isNotNull(schema.subscriptions.universityAmount),
    ))
    .groupBy(schema.subscriptions.universityId);
  const paidRows = await dbInstance
    .select({
      universityId: schema.universityPayouts.universityId,
      total: sql<string>`coalesce(sum(${schema.universityPayouts.amountXof}), 0)`,
    })
    .from(schema.universityPayouts)
    .groupBy(schema.universityPayouts.universityId);

  const earnedBy = new Map(earnedRows.map((row) => [row.universityId, toAmount(row.total)]));
  const paidBy = new Map(paidRows.map((row) => [row.universityId, toAmount(row.total)]));
  return details.map((row) => {
    const earnedXof = earnedBy.get(row.universityId) ?? 0;
    const paidXof = paidBy.get(row.universityId) ?? 0;
    return { ...row, earnedXof, paidXof, dueXof: earnedXof - paidXof };
  });
}

/** Numéro de versement chiffré d'une université, ou null (pour le calcul de son empreinte). */
export async function getUniversityPayoutNumberEncrypted(
  universityId: string,
  database?: PayoutDatabase,
): Promise<string | null> {
  if (!universityId) return null;
  const dbInstance = await resolveDatabase(database);
  const [row] = await dbInstance
    .select({ numberEncrypted: schema.universityPayoutDetails.mobileMoneyNumberEncrypted })
    .from(schema.universityPayoutDetails)
    .where(eq(schema.universityPayoutDetails.universityId, universityId))
    .limit(1);
  return row?.numberEncrypted ?? null;
}

export type UniversityPayoutRow = {
  id: string;
  amountXof: number;
  operator: string;
  operatorReference: string;
  transferredAt: Date;
  createdAt: Date;
};

/** Versements d'une université, du plus récent au plus ancien. */
export async function listUniversityPayouts(
  universityId: string,
  database?: PayoutDatabase,
): Promise<UniversityPayoutRow[]> {
  if (!universityId) return [];
  const dbInstance = await resolveDatabase(database);
  return dbInstance
    .select({
      id: schema.universityPayouts.id,
      amountXof: schema.universityPayouts.amountXof,
      operator: schema.universityPayouts.operator,
      operatorReference: schema.universityPayouts.operatorReference,
      transferredAt: schema.universityPayouts.transferredAt,
      createdAt: schema.universityPayouts.createdAt,
    })
    .from(schema.universityPayouts)
    .where(eq(schema.universityPayouts.universityId, universityId))
    .orderBy(desc(schema.universityPayouts.transferredAt), desc(schema.universityPayouts.createdAt));
}

export type RecordUniversityPayoutResult =
  | { ok: true; payoutId: string; operator: string; dueXof: number }
  | {
    ok: false;
    reason:
      | "invalid_input"
      | "not_authorized"
      | "university_not_found"
      | "no_payout_details"
      | "phone_not_verified"
      | "exceeds_balance"
      | "duplicate_reference";
  };

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "23505";
}

/**
 * Enregistre un versement (super admin seul, non révoqué). phoneHash = empreinte HMAC du numéro
 * de versement, calculée par l'application : il doit avoir été vérifié (WhatsApp ou siège).
 * Refusé si le montant dépasse le solde dû. L'opérateur est relu dans les coordonnées de versement.
 */
export async function recordUniversityPayout(
  input: {
    actorId: string;
    universityId: string;
    amountXof: number;
    operatorReference: string;
    transferredAt: Date;
    phoneHash: string;
    now?: Date;
  },
  database?: PayoutDatabase,
): Promise<RecordUniversityPayoutResult> {
  const now = input.now ?? new Date();
  const reference = typeof input.operatorReference === "string" ? input.operatorReference.trim() : "";
  if (
    !input.actorId
    || !input.universityId
    || !Number.isSafeInteger(input.amountXof)
    || input.amountXof <= 0
    || input.amountXof > UNIVERSITY_PAYOUT_MAX_XOF
    || !OPERATOR_REFERENCE_PATTERN.test(reference)
    || !(input.transferredAt instanceof Date)
    || Number.isNaN(input.transferredAt.getTime())
    || input.transferredAt.getTime() > now.getTime() + TRANSFERRED_AT_TOLERANCE_MS
    || !isHash(input.phoneHash)
  ) {
    return { ok: false, reason: "invalid_input" };
  }
  const dbInstance = await resolveDatabase(database);

  try {
    return await dbInstance.transaction(async (tx) => {
      const [actor] = await tx
        .select({ role: schema.users.role, revokedAt: schema.users.revokedAt })
        .from(schema.users)
        .where(eq(schema.users.id, input.actorId));
      if (!actor || actor.role !== "super_admin" || actor.revokedAt !== null) {
        return { ok: false, reason: "not_authorized" } as const;
      }

      // Verrou de l'université : deux versements simultanés ne dépassent jamais le solde.
      const [university] = await tx
        .select({ id: schema.universities.id })
        .from(schema.universities)
        .where(eq(schema.universities.id, input.universityId))
        .for("update");
      if (!university) return { ok: false, reason: "university_not_found" } as const;

      const [details] = await tx
        .select({ operator: schema.universityPayoutDetails.mobileMoneyOperator })
        .from(schema.universityPayoutDetails)
        .where(eq(schema.universityPayoutDetails.universityId, input.universityId));
      if (!details || !details.operator) return { ok: false, reason: "no_payout_details" } as const;

      const [verified] = await tx
        .select({ id: schema.payoutPhoneVerifications.id })
        .from(schema.payoutPhoneVerifications)
        .where(and(
          eq(schema.payoutPhoneVerifications.universityId, input.universityId),
          eq(schema.payoutPhoneVerifications.phoneHash, input.phoneHash),
          isNotNull(schema.payoutPhoneVerifications.verifiedAt),
        ))
        .limit(1);
      if (verified === undefined) {
        const [manual] = await tx
          .select({ id: schema.payoutPhoneManualRequests.id })
          .from(schema.payoutPhoneManualRequests)
          .where(and(
            eq(schema.payoutPhoneManualRequests.universityId, input.universityId),
            eq(schema.payoutPhoneManualRequests.phoneHash, input.phoneHash),
            eq(schema.payoutPhoneManualRequests.status, "approved"),
          ))
          .limit(1);
        if (manual === undefined) return { ok: false, reason: "phone_not_verified" } as const;
      }

      const [duplicate] = await tx
        .select({ id: schema.universityPayouts.id })
        .from(schema.universityPayouts)
        .where(and(
          eq(schema.universityPayouts.operator, details.operator),
          eq(schema.universityPayouts.operatorReference, reference),
        ))
        .limit(1);
      if (duplicate !== undefined) return { ok: false, reason: "duplicate_reference" } as const;

      const [earned] = await earnedQuery(tx, input.universityId);
      const [paid] = await paidQuery(tx, input.universityId);
      const earnedXof = toAmount(earned?.total);
      const paidXof = toAmount(paid?.total);
      if (Number.isNaN(earnedXof) || Number.isNaN(paidXof)) {
        return { ok: false, reason: "exceeds_balance" } as const;
      }
      const dueBefore = earnedXof - paidXof;
      if (input.amountXof > dueBefore) return { ok: false, reason: "exceeds_balance" } as const;

      const [inserted] = await tx
        .insert(schema.universityPayouts)
        .values({
          universityId: input.universityId,
          amountXof: input.amountXof,
          operator: details.operator,
          operatorReference: reference,
          transferredAt: input.transferredAt,
          recordedBy: input.actorId,
          createdAt: now,
        })
        .returning({ id: schema.universityPayouts.id });
      if (!inserted) throw new Error("university_payout_insert_failed");

      return {
        ok: true,
        payoutId: inserted.id,
        operator: details.operator,
        dueXof: dueBefore - input.amountXof,
      } as const;
    });
  } catch (error) {
    // Deux enregistrements simultanés de la même référence : l'index unique tranche.
    if (isUniqueViolation(error)) return { ok: false, reason: "duplicate_reference" };
    throw error;
  }
}
