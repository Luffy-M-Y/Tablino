// Page Versements du siège (accord du 05/12) : lecture du formulaire et messages, sans base.
// Le Burkina Faso est à l'heure UTC : la date saisie (« AAAA-MM-JJTHH:MM ») est lue en UTC.

const DATETIME_LOCAL_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/**
 * Lit le montant (chiffres, espaces permis), la référence et la date du transfert.
 * Les contrôles définitifs (plafond, format de la référence, date future) restent en base.
 * @param {{ amount: unknown, reference: unknown, transferredAt: unknown }} input
 * @returns {{ ok: true, amountXof: number, operatorReference: string, transferredAt: Date } | { ok: false, message: string }}
 */
export function parseUniversityPayoutForm(input) {
  // \s couvre aussi les espaces insécables (U+00A0, U+202F) des montants copiés.
  const amountText = typeof input.amount === "string" ? input.amount.replace(/\s/g, "") : "";
  if (!/^\d{1,9}$/.test(amountText) || Number(amountText) <= 0) {
    return { ok: false, message: "Indiquez un montant en francs CFA, sans virgule." };
  }
  const reference = typeof input.reference === "string" ? input.reference.trim() : "";
  if (reference.length === 0) {
    return { ok: false, message: "Indiquez la référence du SMS de l’opérateur." };
  }
  const match = typeof input.transferredAt === "string" ? DATETIME_LOCAL_PATTERN.exec(input.transferredAt) : null;
  if (!match) {
    return { ok: false, message: "Indiquez la date et l’heure du transfert." };
  }
  const [, year, month, day, hour, minute] = match.map(Number);
  const transferredAt = new Date(Date.UTC(year, month - 1, day, hour, minute));
  if (
    transferredAt.getUTCFullYear() !== year
    || transferredAt.getUTCMonth() !== month - 1
    || transferredAt.getUTCDate() !== day
    || hour > 23
    || minute > 59
  ) {
    return { ok: false, message: "Indiquez la date et l’heure du transfert." };
  }
  return { ok: true, amountXof: Number(amountText), operatorReference: reference, transferredAt };
}

/** Libellé de l'historique replié : « Voir les versements (N) », au singulier pour 1. */
export function formatPayoutHistoryLabel(count) {
  const total = Number.isSafeInteger(count) && count > 0 ? count : 0;
  return total === 1 ? "Voir le versement (1)" : `Voir les versements (${total})`;
}

/** Valeur par défaut du champ date (« AAAA-MM-JJTHH:MM », UTC). */
export function formatPayoutDateTimeValue(date) {
  return date instanceof Date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 16) : "";
}

const REFUSAL_MESSAGES = Object.freeze({
  invalid_input: "Montant, référence ou date invalide. La référence compte 4 à 64 caractères (lettres, chiffres, « . », « _ », « / », « - ») et la date ne peut pas être dans le futur.",
  not_authorized: "Seul le super admin peut enregistrer un versement.",
  university_not_found: "Université introuvable.",
  no_payout_details: "Cette université n’a pas de coordonnées de versement.",
  phone_not_verified: "Le numéro de versement de cette université n’est pas vérifié.",
  exceeds_balance: "Le montant dépasse le solde dû à cette université.",
  duplicate_reference: "Cette référence est déjà enregistrée pour cet opérateur.",
});

/** Message en français d'un refus de recordUniversityPayout. */
export function universityPayoutRefusalMessage(reason) {
  return typeof reason === "string" && Object.prototype.hasOwnProperty.call(REFUSAL_MESSAGES, reason)
    ? REFUSAL_MESSAGES[reason]
    : "Versement non enregistré. Réessayez.";
}
