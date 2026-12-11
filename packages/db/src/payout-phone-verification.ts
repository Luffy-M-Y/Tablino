import { and, asc, count, desc, eq, gt, inArray, isNotNull, isNull } from "drizzle-orm";
import type { db as sharedDb } from "./client";
import * as schema from "./schema";

// Vérification du numéro Mobile Money par WhatsApp (accord du 03/12). Les empreintes HMAC
// du numéro et du code sont calculées par l'application ; la base ne voit jamais le code.
// Ouverte aussi aux universités actives (accord du 05/12) : celles activées avant la
// vérification vérifient le numéro déjà enregistré depuis leur accueil.

type PayoutPhoneDatabase = typeof sharedDb;

async function resolveDatabase(database?: PayoutPhoneDatabase): Promise<PayoutPhoneDatabase> {
  return database ?? (await import("./client")).db;
}

/** Statuts d'université admis pour la vérification du numéro. */
function canVerifyPayoutPhone(status: unknown): boolean {
  return status === "approved" || status === "active";
}

/** Durée de validité d'un code : 10 minutes. */
export const PAYOUT_PHONE_CODE_TTL_MS = 10 * 60 * 1000;
/** Au plus 5 demandes de code par université et par heure. */
export const PAYOUT_PHONE_MAX_CHALLENGES_PER_HOUR = 5;

const HASH_PATTERN = /^[0-9a-f]{64}$/;

function isHash(value: unknown): value is string {
  return typeof value === "string" && HASH_PATTERN.test(value);
}

export type CreatePayoutPhoneChallengeResult =
  | { ok: true; expiresAt: Date }
  | { ok: false; reason: "invalid_input" | "not_authorized" | "not_approved" | "rate_limited" };

/**
 * Nouveau code pour l'admin d'une université validée (statut approved), compte non révoqué.
 */
export async function createPayoutPhoneChallenge(
  input: { userId: string; universityId: string; phoneHash: string; codeHash: string; now?: Date },
  database?: PayoutPhoneDatabase,
): Promise<CreatePayoutPhoneChallengeResult> {
  if (!input.userId || !input.universityId || !isHash(input.phoneHash) || !isHash(input.codeHash)) {
    return { ok: false, reason: "invalid_input" };
  }
  const now = input.now ?? new Date();
  const dbInstance = await resolveDatabase(database);

  return dbInstance.transaction(async (tx) => {
    const [user] = await tx
      .select({
        role: schema.users.role,
        universityId: schema.users.universityId,
        revokedAt: schema.users.revokedAt,
      })
      .from(schema.users)
      .where(eq(schema.users.id, input.userId));
    if (!user || user.role !== "university_admin" || user.universityId !== input.universityId || user.revokedAt !== null) {
      return { ok: false, reason: "not_authorized" } as const;
    }

    // Verrou de l'université : les demandes simultanées sont comptées l'une après l'autre.
    const [university] = await tx
      .select({ status: schema.universities.status })
      .from(schema.universities)
      .where(eq(schema.universities.id, input.universityId))
      .for("update");
    if (!university || !canVerifyPayoutPhone(university.status)) {
      return { ok: false, reason: "not_approved" } as const;
    }

    const [recent] = await tx
      .select({ total: count() })
      .from(schema.payoutPhoneVerifications)
      .where(and(
        eq(schema.payoutPhoneVerifications.universityId, input.universityId),
        gt(schema.payoutPhoneVerifications.createdAt, new Date(now.getTime() - 60 * 60 * 1000)),
      ));
    if ((recent?.total ?? 0) >= PAYOUT_PHONE_MAX_CHALLENGES_PER_HOUR) {
      return { ok: false, reason: "rate_limited" } as const;
    }

    const expiresAt = new Date(now.getTime() + PAYOUT_PHONE_CODE_TTL_MS);
    await tx.insert(schema.payoutPhoneVerifications).values({
      universityId: input.universityId,
      phoneHash: input.phoneHash,
      codeHash: input.codeHash,
      expiresAt,
      createdAt: now,
    });
    return { ok: true, expiresAt } as const;
  });
}

/**
 * Message WhatsApp reçu (webhook signé) : valide le code encore ouvert dont le numéro et le
 * code correspondent. Renvoie le nombre de vérifications validées (0 ou 1 en pratique).
 */
export async function confirmPayoutPhoneFromWhatsapp(
  input: { phoneHash: string; codeHash: string; now?: Date },
  database?: PayoutPhoneDatabase,
): Promise<number> {
  if (!isHash(input.phoneHash) || !isHash(input.codeHash)) return 0;
  const now = input.now ?? new Date();
  const dbInstance = await resolveDatabase(database);
  const confirmed = await dbInstance
    .update(schema.payoutPhoneVerifications)
    .set({ verifiedAt: now })
    .where(and(
      eq(schema.payoutPhoneVerifications.codeHash, input.codeHash),
      eq(schema.payoutPhoneVerifications.phoneHash, input.phoneHash),
      isNull(schema.payoutPhoneVerifications.verifiedAt),
      gt(schema.payoutPhoneVerifications.expiresAt, now),
    ))
    .returning({ id: schema.payoutPhoneVerifications.id });
  return confirmed.length;
}

/** Vrai si ce numéro a été vérifié pour cette université (WhatsApp, ou siège en secours). */
export async function isPayoutPhoneVerified(
  input: { universityId: string; phoneHash: string },
  database?: PayoutPhoneDatabase,
): Promise<boolean> {
  if (!input.universityId || !isHash(input.phoneHash)) return false;
  const dbInstance = await resolveDatabase(database);
  const [row] = await dbInstance
    .select({ id: schema.payoutPhoneVerifications.id })
    .from(schema.payoutPhoneVerifications)
    .where(and(
      eq(schema.payoutPhoneVerifications.universityId, input.universityId),
      eq(schema.payoutPhoneVerifications.phoneHash, input.phoneHash),
      isNotNull(schema.payoutPhoneVerifications.verifiedAt),
    ))
    .limit(1);
  if (row !== undefined) return true;
  const [manual] = await dbInstance
    .select({ id: schema.payoutPhoneManualRequests.id })
    .from(schema.payoutPhoneManualRequests)
    .where(and(
      eq(schema.payoutPhoneManualRequests.universityId, input.universityId),
      eq(schema.payoutPhoneManualRequests.phoneHash, input.phoneHash),
      eq(schema.payoutPhoneManualRequests.status, "approved"),
    ))
    .limit(1);
  return manual !== undefined;
}

// ─── Secours sans WhatsApp : vérification par le siège (accord du 04/12) ─────

export type PayoutPhoneManualStatus = "pending" | "approved" | "rejected";

export type CreatePayoutPhoneManualRequestResult =
  | { ok: true; created: true; university: { name: string; acronym: string | null } }
  | { ok: true; created: false }
  | { ok: false; reason: "invalid_input" | "not_authorized" | "not_approved" | "already_pending" };

/**
 * Demande de vérification manuelle d'un numéro. Une seule demande ouverte par université :
 * la même demande renvoie created: false ; un autre numéro attend la décision du siège.
 */
export async function createPayoutPhoneManualRequest(
  input: { userId: string; universityId: string; phoneHash: string; phoneEncrypted: string; now?: Date },
  database?: PayoutPhoneDatabase,
): Promise<CreatePayoutPhoneManualRequestResult> {
  if (!input.userId || !input.universityId || !isHash(input.phoneHash) || !input.phoneEncrypted) {
    return { ok: false, reason: "invalid_input" };
  }
  const now = input.now ?? new Date();
  const dbInstance = await resolveDatabase(database);

  return dbInstance.transaction(async (tx) => {
    const [user] = await tx
      .select({
        role: schema.users.role,
        universityId: schema.users.universityId,
        revokedAt: schema.users.revokedAt,
      })
      .from(schema.users)
      .where(eq(schema.users.id, input.userId));
    if (!user || user.role !== "university_admin" || user.universityId !== input.universityId || user.revokedAt !== null) {
      return { ok: false, reason: "not_authorized" } as const;
    }

    // Verrou de l'université : deux demandes simultanées ne créent pas deux lignes ouvertes.
    const [university] = await tx
      .select({ status: schema.universities.status, name: schema.universities.name, acronym: schema.universities.acronym })
      .from(schema.universities)
      .where(eq(schema.universities.id, input.universityId))
      .for("update");
    if (!university || !canVerifyPayoutPhone(university.status)) {
      return { ok: false, reason: "not_approved" } as const;
    }

    const [pending] = await tx
      .select({ phoneHash: schema.payoutPhoneManualRequests.phoneHash })
      .from(schema.payoutPhoneManualRequests)
      .where(and(
        eq(schema.payoutPhoneManualRequests.universityId, input.universityId),
        eq(schema.payoutPhoneManualRequests.status, "pending"),
      ));
    if (pending) {
      return pending.phoneHash === input.phoneHash
        ? { ok: true, created: false } as const
        : { ok: false, reason: "already_pending" } as const;
    }

    await tx.insert(schema.payoutPhoneManualRequests).values({
      universityId: input.universityId,
      phoneHash: input.phoneHash,
      phoneEncrypted: input.phoneEncrypted,
      status: "pending",
      requestedBy: input.userId,
      createdAt: now,
    });
    return { ok: true, created: true, university: { name: university.name, acronym: university.acronym } } as const;
  });
}

/** Dernière décision du siège pour ce numéro, ou null s'il n'y a aucune demande. */
export async function getPayoutPhoneManualStatus(
  input: { universityId: string; phoneHash: string },
  database?: PayoutPhoneDatabase,
): Promise<PayoutPhoneManualStatus | null> {
  if (!input.universityId || !isHash(input.phoneHash)) return null;
  const dbInstance = await resolveDatabase(database);
  const [row] = await dbInstance
    .select({ status: schema.payoutPhoneManualRequests.status })
    .from(schema.payoutPhoneManualRequests)
    .where(and(
      eq(schema.payoutPhoneManualRequests.universityId, input.universityId),
      eq(schema.payoutPhoneManualRequests.phoneHash, input.phoneHash),
    ))
    .orderBy(desc(schema.payoutPhoneManualRequests.createdAt))
    .limit(1);
  const status = row?.status;
  return status === "pending" || status === "approved" || status === "rejected" ? status : null;
}

export type PendingPayoutPhoneManualRequest = {
  id: string;
  universityId: string;
  universityName: string;
  universityAcronym: string | null;
  phoneEncrypted: string;
  requesterName: string | null;
  requesterEmail: string | null;
  createdAt: Date;
};

/** Demandes ouvertes des universités approved ou active, plus anciennes d'abord. */
export async function listPendingPayoutPhoneManualRequests(
  database?: PayoutPhoneDatabase,
): Promise<PendingPayoutPhoneManualRequest[]> {
  const dbInstance = await resolveDatabase(database);
  return dbInstance
    .select({
      id: schema.payoutPhoneManualRequests.id,
      universityId: schema.payoutPhoneManualRequests.universityId,
      universityName: schema.universities.name,
      universityAcronym: schema.universities.acronym,
      phoneEncrypted: schema.payoutPhoneManualRequests.phoneEncrypted,
      requesterName: schema.users.name,
      requesterEmail: schema.users.email,
      createdAt: schema.payoutPhoneManualRequests.createdAt,
    })
    .from(schema.payoutPhoneManualRequests)
    .innerJoin(schema.universities, eq(schema.payoutPhoneManualRequests.universityId, schema.universities.id))
    .leftJoin(schema.users, eq(schema.payoutPhoneManualRequests.requestedBy, schema.users.id))
    .where(and(
      eq(schema.payoutPhoneManualRequests.status, "pending"),
      inArray(schema.universities.status, ["approved", "active"]),
    ))
    .orderBy(asc(schema.payoutPhoneManualRequests.createdAt));
}

export type DecidePayoutPhoneManualRequestResult =
  | { ok: true; universityName: string; notifyEmail: string | null }
  | { ok: false; reason: "invalid_input" | "not_authorized" | "not_found" | "already_decided" | "not_approved" };

/**
 * Décision du super admin (seul) : approved (numéro vérifié, bouton du contrat activé) ou
 * rejected. notifyEmail = adresse du demandeur s'il est encore admin non révoqué de l'université.
 */
export async function decidePayoutPhoneManualRequest(
  input: { actorId: string; requestId: string; decision: "approved" | "rejected"; now?: Date },
  database?: PayoutPhoneDatabase,
): Promise<DecidePayoutPhoneManualRequestResult> {
  if (!input.actorId || !input.requestId || (input.decision !== "approved" && input.decision !== "rejected")) {
    return { ok: false, reason: "invalid_input" };
  }
  const now = input.now ?? new Date();
  const dbInstance = await resolveDatabase(database);

  return dbInstance.transaction(async (tx) => {
    const [actor] = await tx
      .select({ role: schema.users.role, revokedAt: schema.users.revokedAt })
      .from(schema.users)
      .where(eq(schema.users.id, input.actorId));
    if (!actor || actor.role !== "super_admin" || actor.revokedAt !== null) {
      return { ok: false, reason: "not_authorized" } as const;
    }

    const [request] = await tx
      .select({
        status: schema.payoutPhoneManualRequests.status,
        universityId: schema.payoutPhoneManualRequests.universityId,
        requestedBy: schema.payoutPhoneManualRequests.requestedBy,
      })
      .from(schema.payoutPhoneManualRequests)
      .where(eq(schema.payoutPhoneManualRequests.id, input.requestId))
      .for("update");
    if (!request) return { ok: false, reason: "not_found" } as const;
    if (request.status !== "pending") return { ok: false, reason: "already_decided" } as const;

    const [university] = await tx
      .select({ name: schema.universities.name, status: schema.universities.status })
      .from(schema.universities)
      .where(eq(schema.universities.id, request.universityId));
    if (!university || !canVerifyPayoutPhone(university.status)) {
      return { ok: false, reason: "not_approved" } as const;
    }

    await tx
      .update(schema.payoutPhoneManualRequests)
      .set({ status: input.decision, decidedBy: input.actorId, decidedAt: now })
      .where(and(
        eq(schema.payoutPhoneManualRequests.id, input.requestId),
        eq(schema.payoutPhoneManualRequests.status, "pending"),
      ));

    let notifyEmail: string | null = null;
    if (input.decision === "approved" && request.requestedBy) {
      const [requester] = await tx
        .select({
          email: schema.users.email,
          role: schema.users.role,
          universityId: schema.users.universityId,
          revokedAt: schema.users.revokedAt,
        })
        .from(schema.users)
        .where(eq(schema.users.id, request.requestedBy));
      if (
        requester
        && requester.role === "university_admin"
        && requester.universityId === request.universityId
        && requester.revokedAt === null
      ) {
        notifyEmail = requester.email;
      }
    }
    return { ok: true, universityName: university.name, notifyEmail } as const;
  });
}
