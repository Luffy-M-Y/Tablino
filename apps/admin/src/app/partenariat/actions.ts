"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { buildAdminLoginUrl } from "@/lib/admin-return-url.mjs";
import { requireApprovedUniversityAdmin } from "@/lib/authorization";
import { CONTRACT_VERSION } from "@/lib/partnership-contract.mjs";
import {
  NOT_MOBILE_PHONE_MESSAGE,
  checkPayoutPhoneForOperator,
  detectBurkinaMobileNetwork,
  validatePartnershipInput,
} from "@/lib/partnership-validation.mjs";
import { encryptPayoutNumberWithEnv } from "@/lib/payout-encryption.mjs";
import {
  buildWhatsappVerificationLink,
  generatePayoutPhoneCode,
  hashPayoutPhone,
  hashPayoutPhoneCode,
} from "@/lib/payout-phone-verification.mjs";
import { notifySuperAdminOfPayoutPhoneRequest } from "@/lib/payout-phone-manual-alert";
import { parseAndValidateBurkinaPhone } from "@/lib/phone-countries";
import {
  completeUniversityPartnership,
  createPayoutPhoneChallenge,
  createPayoutPhoneManualRequest,
  getPayoutPhoneManualStatus,
  isPayoutPhoneVerified,
  type PayoutPhoneManualStatus,
  updateUniversityRegistration,
} from "@tablino/db";

export type PartnershipActionState = {
  status: "idle" | "error" | "success";
  message: string | null;
  errors?: Record<string, string>;
};

function readStringField(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

export async function completePartnershipAction(
  _previousState: PartnershipActionState,
  formData: FormData,
): Promise<PartnershipActionState> {
  const user = await requireApprovedUniversityAdmin();
  const universityId = user.universityId;

  const operator = readStringField(formData, "operator");
  const holderName = readStringField(formData, "holderName");
  const phone = readStringField(formData, "phone");
  const acceptContract = formData.get("acceptContract");
  const certifyAuthorsConsent = formData.get("certifyAuthorsConsent");
  const acceptContentResponsibility = formData.get("acceptContentResponsibility");
  const confirmAddresses = formData.get("confirmAddresses");

  if (confirmAddresses !== "on") {
    const message = "Vérifiez les adresses définitives avant de valider le contrat.";
    return { status: "error", message, errors: { confirmAddresses: message } };
  }

  const phoneResult = parseAndValidateBurkinaPhone(phone);
  if (!phoneResult.ok || phoneResult.phone === null) {
    const phoneError = !phoneResult.ok ? phoneResult.error : "Le numéro de téléphone est obligatoire.";
    return {
      status: "error",
      message: phoneError,
      errors: { phone: phoneError },
    };
  }

  // Opérateur choisi et numéro contrôlés ensemble (accord du 05/12) : Orange et Moov par préfixe, Wave tout mobile.
  const operatorPhoneError = checkPayoutPhoneForOperator(operator, phoneResult.phone);
  if (operatorPhoneError !== null) {
    return {
      status: "error",
      message: operatorPhoneError,
      errors: { phone: operatorPhoneError },
    };
  }

  const validation = validatePartnershipInput({
    operator,
    holderName,
    acceptContract,
    certifyAuthorsConsent,
    acceptContentResponsibility,
  });

  if (!validation.ok) {
    const firstErrorMessage = Object.values(validation.errors)[0] ?? "Données invalides.";
    return {
      status: "error",
      message: firstErrorMessage,
      errors: validation.errors,
    };
  }

  // Numéro vérifié par WhatsApp obligatoire, même si la page est contournée (accord du 03/12).
  const phoneHash = hashPayoutPhone(phoneResult.phone, process.env.PAYOUT_ENCRYPTION_KEY);
  let phoneVerified = false;
  try {
    phoneVerified = phoneHash !== null && await isPayoutPhoneVerified({ universityId, phoneHash });
  } catch {
    phoneVerified = false;
  }
  if (!phoneVerified) {
    const message = "Vérifiez d’abord ce numéro (WhatsApp ou siège).";
    return { status: "error", message, errors: { phone: message } };
  }

  let numberEncrypted: string;
  try {
    numberEncrypted = encryptPayoutNumberWithEnv(phoneResult.phone);
  } catch {
    return {
      status: "error",
      message: "Impossible de traiter les coordonnées de versement actuellement.",
    };
  }

  let result;
  try {
    result = await completeUniversityPartnership({
      userId: user.id,
      universityId,
      operator: validation.data.operator,
      holderName: validation.data.holderName,
      numberEncrypted,
      contractVersion: CONTRACT_VERSION,
    });
  } catch {
    return {
      status: "error",
      message: "Une erreur est survenue lors de l'enregistrement.",
    };
  }

  if (!result.ok) {
    if (result.reason === "not_authorized") {
      redirect("/");
    }
    if (result.reason === "not_approved") {
      redirect("/");
    }
    if (result.reason === "slug_taken") {
      return {
        status: "error",
        message: "Cette adresse est déjà utilisée par une autre université. Modifiez l’acronyme ou la localité.",
      };
    }
    if (result.reason === "invalid_address") {
      return {
        status: "error",
        message: "L’acronyme ou la localité enregistrés ne permettent pas de créer une adresse valide. Modifiez-les.",
      };
    }
    if (result.reason === "locality_required") {
      return {
        status: "error",
        message: "Une université avec cet acronyme existe déjà. Précisez la localité.",
      };
    }
    if (result.reason === "address_taken") {
      return {
        status: "error",
        message: "Une université avec cet acronyme et cette localité existe déjà. Modifiez l’acronyme ou la localité.",
      };
    }
    if (result.reason === "already_completed") {
      return {
        status: "error",
        message: "Le contrat a déjà été validé ; l’adresse ne peut plus être modifiée.",
      };
    }
    return {
      status: "error",
      message: result.reason === "invalid_input"
        ? "Vérifiez les informations du contrat."
        : "Impossible de valider les conditions de publication.",
    };
  }

  // La session est liée à l'hôte actuel (cookie sans domaine) : connexion
  // à refaire sur la nouvelle adresse d'administration.
  const loginUrl = buildAdminLoginUrl({
    slug: result.slug,
    adminRootDomain: process.env.ADMIN_ROOT_DOMAIN ?? "",
    secure: process.env.NODE_ENV === "production",
  });
  redirect(loginUrl ?? "/");
}

export type RegistrationActionState = {
  status: "idle" | "error" | "success";
  message: string | null;
  acronym: string;
  locality: string;
  visibility: "private" | "public";
};

export async function updateRegistrationAction(
  previousState: RegistrationActionState,
  formData: FormData,
): Promise<RegistrationActionState> {
  const user = await requireApprovedUniversityAdmin();

  const acronym = readStringField(formData, "acronym");
  const locality = readStringField(formData, "locality");
  const visibilityField = readStringField(formData, "visibility");
  if (visibilityField !== "private" && visibilityField !== "public") {
    return {
      acronym,
      locality,
      visibility: previousState.visibility,
      status: "error",
      message: "Choisissez la visibilité de l’université.",
    };
  }
  const values: Pick<RegistrationActionState, "acronym" | "locality" | "visibility"> = {
    acronym,
    locality,
    visibility: visibilityField,
  };

  let result;
  try {
    result = await updateUniversityRegistration({
      userId: user.id,
      universityId: user.universityId,
      acronym,
      locality: locality.trim() || null,
      visibility: visibilityField,
    });
  } catch {
    return { ...values, status: "error", message: "Une erreur est survenue lors de l'enregistrement." };
  }

  if (!result.ok) {
    if (result.reason === "not_authorized" || result.reason === "not_approved") {
      redirect("/");
    }
    const message = {
      invalid_input: "Vérifiez l’acronyme (20 caractères maximum) et la localité (60 caractères maximum).",
      already_completed: "Le contrat a déjà été validé ; l’adresse ne peut plus être modifiée.",
      locality_required: "Une université avec cet acronyme existe déjà. Précisez la localité.",
      address_taken: "Une université avec cet acronyme et cette localité existe déjà.",
    }[result.reason];
    return { ...values, status: "error", message };
  }

  revalidatePath("/partenariat");
  return { ...values, status: "success", message: "Modifications enregistrées." };
}

export type PayoutPhoneVerificationStart =
  | { ok: true; link: string; code: string; expiresAt: string }
  | { ok: false; message: string };

/**
 * Demande de vérification du numéro Mobile Money (accord du 03/12) : code de 6 chiffres
 * valable 10 min et lien WhatsApp vers le numéro MyTablino, message déjà écrit.
 */
export async function startPayoutPhoneVerificationAction(rawPhone: string): Promise<PayoutPhoneVerificationStart> {
  const user = await requireApprovedUniversityAdmin();
  const phoneResult = parseAndValidateBurkinaPhone(typeof rawPhone === "string" ? rawPhone : "");
  if (!phoneResult.ok || phoneResult.phone === null) {
    return { ok: false, message: !phoneResult.ok ? phoneResult.error : "Le numéro de téléphone est obligatoire." };
  }
  if (detectBurkinaMobileNetwork(phoneResult.phone) === null) {
    return { ok: false, message: NOT_MOBILE_PHONE_MESSAGE };
  }
  const code = generatePayoutPhoneCode();
  const keyHex = process.env.PAYOUT_ENCRYPTION_KEY;
  const phoneHash = hashPayoutPhone(phoneResult.phone, keyHex);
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
    if (result.reason === "not_authorized" || result.reason === "not_approved") redirect("/");
    return {
      ok: false,
      message: result.reason === "rate_limited"
        ? "Trop de demandes. Réessayez dans une heure."
        : "Vérification impossible. Réessayez.",
    };
  }
  return { ok: true, link, code, expiresAt: result.expiresAt.toISOString() };
}

export type PayoutPhoneVerificationStatus = { verified: boolean; manual: PayoutPhoneManualStatus | null };

/**
 * État de la vérification du numéro saisi (WhatsApp ou siège), lu par la page pendant l'attente.
 */
export async function getPayoutPhoneVerificationStatusAction(rawPhone: string): Promise<PayoutPhoneVerificationStatus> {
  const user = await requireApprovedUniversityAdmin();
  const unknown: PayoutPhoneVerificationStatus = { verified: false, manual: null };
  const phoneResult = parseAndValidateBurkinaPhone(typeof rawPhone === "string" ? rawPhone : "");
  if (!phoneResult.ok || phoneResult.phone === null) return unknown;
  const phoneHash = hashPayoutPhone(phoneResult.phone, process.env.PAYOUT_ENCRYPTION_KEY);
  if (phoneHash === null) return unknown;
  try {
    const [verified, manual] = await Promise.all([
      isPayoutPhoneVerified({ universityId: user.universityId, phoneHash }),
      getPayoutPhoneManualStatus({ universityId: user.universityId, phoneHash }),
    ]);
    return { verified, manual };
  } catch {
    return unknown;
  }
}

export type PayoutPhoneManualRequestResult = { ok: true } | { ok: false; message: string };

/**
 * Secours sans WhatsApp (accord du 04/12) : demande de vérification par le siège, numéro chiffré.
 * Le siège est alerté par e-mail ; un échec d'envoi ne bloque pas la demande.
 */
export async function requestPayoutPhoneManualVerificationAction(rawPhone: string): Promise<PayoutPhoneManualRequestResult> {
  const user = await requireApprovedUniversityAdmin();
  const phoneResult = parseAndValidateBurkinaPhone(typeof rawPhone === "string" ? rawPhone : "");
  if (!phoneResult.ok || phoneResult.phone === null) {
    return { ok: false, message: !phoneResult.ok ? phoneResult.error : "Le numéro de téléphone est obligatoire." };
  }
  if (detectBurkinaMobileNetwork(phoneResult.phone) === null) {
    return { ok: false, message: NOT_MOBILE_PHONE_MESSAGE };
  }
  const unavailable = { ok: false, message: "Demande impossible pour le moment. Réessayez plus tard." } as const;
  const phoneHash = hashPayoutPhone(phoneResult.phone, process.env.PAYOUT_ENCRYPTION_KEY);
  if (phoneHash === null) return unavailable;
  let phoneEncrypted: string;
  try {
    phoneEncrypted = encryptPayoutNumberWithEnv(phoneResult.phone);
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
    if (result.reason === "not_authorized" || result.reason === "not_approved") redirect("/");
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
