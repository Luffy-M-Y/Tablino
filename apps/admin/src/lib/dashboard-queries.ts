import {
  db,
  eq,
  getDashboardCounts,
  getSuperAdminDashboardData,
  getSuperAdminLectorDashboardData,
  getSuperAdminRevenue as fetchSuperAdminRevenue,
  getUniversityPayoutBalance,
  getUniversityPayoutNumberEncrypted,
  isPayoutPhoneVerified,
  listUniversityPayouts,
  schema,
} from "@tablino/db";
import {
  AuthorizationDeniedError,
  createAuthOptions,
  getCurrentUniversityId,
  requireUniversityAccess,
  SessionRequiredError,
} from "@tablino/auth";
import { getServerSession } from "next-auth/next";
import { forbidden, redirect } from "next/navigation";
import { getAdminHostContext } from "@/lib/admin-host-context";
import { requireAdminPermission } from "@/lib/authorization";
import { isSuperAdminLectorDashboardAllowed } from "@/lib/lector-dashboard-access.mjs";
import { decryptPayoutNumberWithEnv } from "@/lib/payout-encryption.mjs";
import { formatBurkinaPhoneForDisplay, hashPayoutPhone } from "@/lib/payout-phone-verification.mjs";

function handleGuardError(error: unknown): never {
  if (error instanceof SessionRequiredError) redirect("/api/auth/signin");
  if (error instanceof AuthorizationDeniedError) forbidden();
  throw error;
}

export async function getDashboardCountsForUniversity(universityId: string) {
  try {
    await requireAdminPermission("structure");
    await requireUniversityAccess("admin", universityId);
  } catch (error) {
    return handleGuardError(error);
  }

  return getDashboardCounts(universityId);
}

/** Versements reçus par l'université de l'admin (accord du 05/12) : solde et registre. */
export async function getUniversityPayoutSummary(universityId: string) {
  try {
    await requireAdminPermission("structure");
    await requireUniversityAccess("admin", universityId);
  } catch (error) {
    return handleGuardError(error);
  }

  const [balance, payouts] = await Promise.all([
    getUniversityPayoutBalance(universityId),
    listUniversityPayouts(universityId),
  ]);
  return { balance, payouts };
}

/**
 * Numéro de versement enregistré au partenariat et son état (accord du 05/12) : affiché sur
 * l'accueil tant qu'il n'est pas vérifié. null si aucune coordonnée ou numéro illisible.
 */
export async function getUniversityPayoutPhoneState(universityId: string) {
  try {
    await requireAdminPermission("structure");
    await requireUniversityAccess("admin", universityId);
  } catch (error) {
    return handleGuardError(error);
  }

  const numberEncrypted = await getUniversityPayoutNumberEncrypted(universityId);
  if (numberEncrypted === null) return null;
  try {
    const plain = decryptPayoutNumberWithEnv(numberEncrypted);
    const phone = formatBurkinaPhoneForDisplay(plain);
    const phoneHash = hashPayoutPhone(plain, process.env.PAYOUT_ENCRYPTION_KEY);
    if (phone === null || phoneHash === null) return null;
    return { phone, verified: await isPayoutPhoneVerified({ universityId, phoneHash }) };
  } catch {
    return null;
  }
}

export async function getSuperAdminDashboard() {
  try {
    await requireAdminPermission("globalDashboard");
  } catch (error) {
    return handleGuardError(error);
  }

  return getSuperAdminDashboardData();
}

export async function getSuperAdminRevenue() {
  try {
    await requireAdminPermission("revenues");
  } catch (error) {
    return handleGuardError(error);
  }

  return fetchSuperAdminRevenue();
}

export async function getSuperAdminLectorDashboard() {
  const session = await getServerSession(createAuthOptions({
    surface: "admin",
    getCurrentUniversityId,
  }));
  if (!session?.user?.id) redirect("/login");

  const [user] = await db
    .select({
      role: schema.users.role,
      universityId: schema.users.universityId,
      revokedAt: schema.users.revokedAt,
    })
    .from(schema.users)
    .where(eq(schema.users.id, session.user.id))
    .limit(1);
  const hostContext = await getAdminHostContext();
  if (!user || !isSuperAdminLectorDashboardAllowed(user, hostContext)) forbidden();

  return getSuperAdminLectorDashboardData();
}
