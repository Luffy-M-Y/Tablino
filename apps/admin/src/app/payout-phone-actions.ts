"use server";

import { getUniversityPayoutNumberEncrypted } from "@tablino/db";
import { requireRoleOnHost } from "@/lib/authorization";
import { decryptPayoutNumberWithEnv } from "@/lib/payout-encryption.mjs";
import {
  UNKNOWN_PAYOUT_PHONE_STATUS,
  getPayoutPhoneVerificationStatus,
  requestPayoutPhoneManualVerification,
  startPayoutPhoneVerification,
  type PayoutPhoneManualRequestResult,
  type PayoutPhoneVerificationStart,
  type PayoutPhoneVerificationStatus,
} from "@/lib/payout-phone-verification-flow";

// Accueil d'une université active dont le numéro de versement n'est pas vérifié (accord du 05/12).
// Le numéro vient TOUJOURS des coordonnées enregistrées au partenariat, jamais du navigateur :
// ces actions ne vérifient que ce numéro-là.

type ActiveAdmin = { id: string; universityId: string; phone: string };

/** Admin d'une université active, non révoqué, sur son hôte, avec un numéro enregistré lisible. */
async function readActiveAdminPayoutPhone(): Promise<ActiveAdmin | null> {
  try {
    const user = await requireRoleOnHost(["university_admin"]);
    if (user.universityStatus !== "active" || !user.universityId) return null;
    const numberEncrypted = await getUniversityPayoutNumberEncrypted(user.universityId);
    if (numberEncrypted === null) return null;
    const phone = decryptPayoutNumberWithEnv(numberEncrypted);
    if (typeof phone !== "string" || phone.length === 0) return null;
    return { id: user.id, universityId: user.universityId, phone };
  } catch {
    return null;
  }
}

export async function startActivePayoutPhoneVerificationAction(): Promise<PayoutPhoneVerificationStart> {
  const admin = await readActiveAdminPayoutPhone();
  const refused = { ok: false, message: "Vérification impossible. Rechargez la page." } as const;
  if (admin === null) return refused;
  return (await startPayoutPhoneVerification(admin, admin.phone)) ?? refused;
}

export async function getActivePayoutPhoneVerificationStatusAction(): Promise<PayoutPhoneVerificationStatus> {
  const admin = await readActiveAdminPayoutPhone();
  if (admin === null) return UNKNOWN_PAYOUT_PHONE_STATUS;
  return getPayoutPhoneVerificationStatus(admin.universityId, admin.phone);
}

export async function requestActivePayoutPhoneManualVerificationAction(): Promise<PayoutPhoneManualRequestResult> {
  const admin = await readActiveAdminPayoutPhone();
  const refused = { ok: false, message: "Demande impossible. Rechargez la page." } as const;
  if (admin === null) return refused;
  return (await requestPayoutPhoneManualVerification(admin, admin.phone)) ?? refused;
}
