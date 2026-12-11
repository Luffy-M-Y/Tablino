import { and, count, desc, eq, gte, isNull } from "drizzle-orm";
import type { db as sharedDb } from "./client";
import * as schema from "./schema";

// Paiements en cours chez l'agrégateur (accord du 07/12). Le webhook SasPay donne seulement
// l'identifiant de la transaction : le serveur relit les sessions ouvertes récentes chez SasPay
// pour retrouver l'étudiant. Une ligne ne prouve aucun paiement ; seule la relecture compte.

type CheckoutDatabase = typeof sharedDb;

async function resolveDatabase(database?: CheckoutDatabase): Promise<CheckoutDatabase> {
  return database ?? (await import("./client")).db;
}

/** Une session reste « ouverte » pour le webhook pendant 24 heures. */
export const PAYMENT_CHECKOUT_OPEN_HOURS = 24;
/** Au plus 200 sessions relues par webhook (audit du 09/12, F1). */
export const PAYMENT_CHECKOUT_SCAN_LIMIT = 200;
/** Lignes lues en base avant le tri par étudiant. */
export const PAYMENT_CHECKOUT_READ_LIMIT = 500;
/** Au plus 3 sessions par étudiant parmi celles relues : un étudiant ne peut pas évincer les autres. */
export const PAYMENT_CHECKOUT_PER_USER = 3;
/** Au plus 5 sessions créées par étudiant et par heure (audit du 09/12, F1). */
export const PAYMENT_CHECKOUT_HOURLY_LIMIT = 5;

const PROVIDER_PATTERN = /^[a-z]{2,20}$/;
// Lettres, chiffres, « - » et « _ » ; jamais de « . » (séparateur du jeton du cookie).
const IDENTIFIER_PATTERN = /^[A-Za-z0-9_-]{4,64}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PaymentCheckoutRow = {
  sessionId: string;
  userId: string;
  universityId: string;
  amountXof: number;
  createdAt: Date;
};

/** Enregistre une session de paiement créée chez l'agrégateur pour cet étudiant. */
export async function recordPaymentCheckout(
  input: { provider: string; sessionId: string; userId: string; universityId: string; amountXof: number },
  database?: CheckoutDatabase,
): Promise<{ ok: true } | { ok: false; reason: "invalid_input" }> {
  if (
    !PROVIDER_PATTERN.test(input.provider)
    || !IDENTIFIER_PATTERN.test(input.sessionId)
    || !UUID_PATTERN.test(input.userId)
    || !UUID_PATTERN.test(input.universityId)
    || !Number.isSafeInteger(input.amountXof)
    || input.amountXof <= 0
  ) {
    return { ok: false, reason: "invalid_input" };
  }
  await (await resolveDatabase(database))
    .insert(schema.paymentCheckouts)
    .values({
      provider: input.provider,
      sessionId: input.sessionId,
      userId: input.userId,
      universityId: input.universityId,
      amountXof: input.amountXof,
    })
    .onConflictDoNothing();
  return { ok: true };
}

/**
 * Vrai si l'étudiant peut créer une session de paiement : moins de 5 créées dans la dernière heure.
 * null : entrée invalide (le lancement est alors refusé).
 */
export async function canCreatePaymentCheckout(
  input: { provider: string; userId: string; now: Date },
  database?: CheckoutDatabase,
): Promise<boolean | null> {
  if (!PROVIDER_PATTERN.test(input.provider) || !UUID_PATTERN.test(input.userId)) return null;
  const since = new Date(input.now.getTime() - 60 * 60 * 1000);
  const rows = await (await resolveDatabase(database))
    .select({ total: count() })
    .from(schema.paymentCheckouts)
    .where(and(
      eq(schema.paymentCheckouts.provider, input.provider),
      eq(schema.paymentCheckouts.userId, input.userId),
      gte(schema.paymentCheckouts.createdAt, since),
    ))
    .limit(1);
  const total = Number(rows[0]?.total ?? 0);
  return Number.isFinite(total) && total < PAYMENT_CHECKOUT_HOURLY_LIMIT;
}

/**
 * Sessions non terminées des dernières 24 heures, les plus récentes d'abord : 3 au plus par
 * étudiant, 200 au plus en tout. Un étudiant qui multiplie les sessions n'en garde que 3.
 */
export async function listOpenPaymentCheckouts(
  input: { provider: string; now: Date },
  database?: CheckoutDatabase,
): Promise<PaymentCheckoutRow[]> {
  if (!PROVIDER_PATTERN.test(input.provider)) return [];
  const since = new Date(input.now.getTime() - PAYMENT_CHECKOUT_OPEN_HOURS * 60 * 60 * 1000);
  const rows = await (await resolveDatabase(database))
    .select({
      sessionId: schema.paymentCheckouts.sessionId,
      userId: schema.paymentCheckouts.userId,
      universityId: schema.paymentCheckouts.universityId,
      amountXof: schema.paymentCheckouts.amountXof,
      createdAt: schema.paymentCheckouts.createdAt,
    })
    .from(schema.paymentCheckouts)
    .where(and(
      eq(schema.paymentCheckouts.provider, input.provider),
      isNull(schema.paymentCheckouts.completedAt),
      gte(schema.paymentCheckouts.createdAt, since),
    ))
    .orderBy(desc(schema.paymentCheckouts.createdAt))
    .limit(PAYMENT_CHECKOUT_READ_LIMIT);
  const perUser = new Map<string, number>();
  const kept: PaymentCheckoutRow[] = [];
  for (const row of rows) {
    if (kept.length >= PAYMENT_CHECKOUT_SCAN_LIMIT) break;
    if (!IDENTIFIER_PATTERN.test(row.sessionId)) continue;
    const seen = perUser.get(row.userId) ?? 0;
    if (seen >= PAYMENT_CHECKOUT_PER_USER) continue;
    perUser.set(row.userId, seen + 1);
    kept.push(row);
  }
  return kept;
}

/** Marque la session terminée après l'enregistrement du paiement (sans effet si elle est absente). */
export async function markPaymentCheckoutCompleted(
  input: { provider: string; sessionId: string; transactionId: string; now: Date },
  database?: CheckoutDatabase,
): Promise<void> {
  if (
    !PROVIDER_PATTERN.test(input.provider)
    || !IDENTIFIER_PATTERN.test(input.sessionId)
    || !IDENTIFIER_PATTERN.test(input.transactionId)
  ) {
    return;
  }
  await (await resolveDatabase(database))
    .update(schema.paymentCheckouts)
    .set({ transactionId: input.transactionId, completedAt: input.now })
    .where(and(
      eq(schema.paymentCheckouts.provider, input.provider),
      eq(schema.paymentCheckouts.sessionId, input.sessionId),
      isNull(schema.paymentCheckouts.completedAt),
    ));
}

/** Nom et e-mail de l'étudiant, exigés par SasPay pour créer la session ; null si absent. */
export async function getStudentPaymentContact(
  userId: string,
  database?: CheckoutDatabase,
): Promise<{ email: string; name: string | null } | null> {
  if (!UUID_PATTERN.test(userId)) return null;
  const rows = await (await resolveDatabase(database))
    .select({ email: schema.users.email, name: schema.users.name, role: schema.users.role })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);
  const row = rows[0];
  if (!row || row.role !== "student" || typeof row.email !== "string" || row.email === "") return null;
  return { email: row.email, name: typeof row.name === "string" && row.name.trim() !== "" ? row.name.trim() : null };
}
