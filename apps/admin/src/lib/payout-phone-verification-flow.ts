import "server-only";

import {
  createPayoutPhoneChallenge,
  createPayoutPhoneManualRequest,
  getPayoutPhoneManualStatus,
  isPayoutPhoneVerified,
  type PayoutPhoneManualStatus,
} from "@tablino/db";
import { NOT_MOBILE_PHONE_MESSAGE, detectBurkinaMobileNetwork } from "@/lib/partnership-validation.mjs";
import { encryptPayoutNumberWithEnv } from "@/lib/payout-encryption.mjs";
import { notifySuperAdminOfPayoutPhoneRequest } from "@/lib/payout-phone-manual-alert";
import {
  buildWhatsappVerificationLink,
  generatePayoutPhoneCode,
  hashPayoutPhone,
  hashPayoutPhoneCode,
} from "@/lib/payout-phone-verification.mjs";

// Vérification du numéro Mobile Money, commune à /partenariat (numéro saisi) et à l'accueil
// d'une université active (numéro enregistré, accord du 05/12). Le numéro reçu est déjà
// normalisé (+226 et 8 chiffres) ; l'appelant a contrôlé la session. null = accès refusé
// par la base (compte, rôle, université ou statut) : l'appelant décide de la suite.

type VerifyingAdmin = { id: string; universityId: string };

export type PayoutPhoneVerificationStart =
  | { ok: true; link: string; code: string; expiresAt: string }
  | { ok: false; message: string };

export type PayoutPhoneVerificationStatus = { verified: boolean; manual: PayoutPhoneManualStatus | null };

export type PayoutPhoneManualRequestResult = { ok: true } | { ok: false; message: string };

export const UNKNOWN_PAYOUT_PHONE_STATUS: PayoutPhoneVerificationStatus = { verified: false, manual: null };

/** Code de 6 chiffres valable 10 min et lien WhatsApp vers le numéro MyTablino (accord du 03/12). */
export async function startPayoutPhoneVerification(
  user: VerifyingAdmin,
  phone: string,
): Promise<PayoutPhoneVerificationStart | null> {
  if (detectBurkinaMobileNetwork(phone) === null) {
    return { ok: false, message: NOT_MOBILE_PHONE_MESSAGE };
  }
  const code = generatePayoutPhoneCode();
  const keyHex = process.env.PAYOUT_ENCRYPTION_KEY;
  const phoneHash = hashPayoutPhone(phone, keyHex);
  const codeHash = hashPayoutPhoneCode(code, keyHex);
  const link = buildWhatsappVerificationLink(process.env.WHATSAPP_BUSINESS_NUMBER, code);
  if (phoneHash === null || codeHash === null || link === null) {
    return { ok: false, message: "Vérification indisponible pour le moment. Réessayez plus tard." };
  }
  let result;
  try {
    result = await createPayoutPhoneChallenge({ userId: user.id, universityId: user.universityId, phoneHash, codeHash });
  } catch {
    return { ok: false, message: "Vérification indisponible pour le moment. Réessayez plus tard." };
  }
  if (!result.ok) {
    if (result.reason === "not_authorized" || result.reason === "not_approved") return null;
    return {
      ok: false,
      message: result.reason === "rate_limited"
        ? "Trop de demandes. Réessayez dans une heure."
        : "Vérification impossible. Réessayez.",
    };
  }
  return { ok: true, link, code, expiresAt: result.expiresAt.toISOString() };
}

/** État de la vérification du numéro (WhatsApp ou siège), lu par la page pendant l'attente. */
export async function getPayoutPhoneVerificationStatus(
  universityId: string,
  phone: string,
): Promise<PayoutPhoneVerificationStatus> {
  const phoneHash = hashPayoutPhone(phone, process.env.PAYOUT_ENCRYPTION_KEY);
  if (phoneHash === null) return UNKNOWN_PAYOUT_PHONE_STATUS;
  try {
    const [verified, manual] = await Promise.all([
      isPayoutPhoneVerified({ universityId, phoneHash }),
      getPayoutPhoneManualStatus({ universityId, phoneHash }),
    ]);
    return { verified, manual };
  } catch {
    return UNKNOWN_PAYOUT_PHONE_STATUS;
  }
}

/**
 * Secours sans WhatsApp (accord du 04/12) : demande de vérification par le siège, numéro chiffré.
 * Le siège est alerté par e-mail ; un échec d'envoi ne bloque pas la demande.
 */
export async function requestPayoutPhoneManualVerification(
  user: VerifyingAdmin,
  phone: string,
): Promise<PayoutPhoneManualRequestResult | null> {
  if (detectBurkinaMobileNetwork(phone) === null) {
    return { ok: false, message: NOT_MOBILE_PHONE_MESSAGE };
  }
  const unavailable = { ok: false, message: "Demande impossible pour le moment. Réessayez plus tard." } as const;
  const phoneHash = hashPayoutPhone(phone, process.env.PAYOUT_ENCRYPTION_KEY);
  if (phoneHash === null) return unavailable;
  let phoneEncrypted: string;
  try {
    phoneEncrypted = encryptPayoutNumberWithEnv(phone);
  } catch {
    return unavailable;
  }
  let result;
  try {
    result = await createPayoutPhoneManualRequest({ userId: user.id, universityId: user.universityId, phoneHash, phoneEncrypted });
  } catch {
    return unavailable;
  }
  if (!result.ok) {
    if (result.reason === "not_authorized" || result.reason === "not_approved") return null;
    return {
      ok: false,
      message: result.reason === "already_pending"
        ? "Une demande pour un autre numéro attend déjà la réponse du siège."
        : "Demande impossible. Réessayez.",
    };
  }
  if (result.created) {
    await notifySuperAdminOfPayoutPhoneRequest(result.university);
  }
  return { ok: true };
}
