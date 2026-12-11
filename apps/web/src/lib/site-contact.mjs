// Contacts publics de MyTablino, affichés dans le pied de page de la vitrine.

/** Téléphone au format international E.164 (Burkina Faso, +226). */
export const CONTACT_PHONE_E164 = "+22654154862";

/** Téléphone lisible : indicatif puis groupes de deux chiffres. */
export function formatContactPhone(e164) {
  if (typeof e164 !== "string" || !/^\+226\d{8}$/.test(e164)) return null;
  const digits = e164.slice(4);
  return `+226 ${digits.match(/\d{2}/g).join(" ")}`;
}

/** Lien d'appel ; null si le numéro n'est pas un numéro burkinabè valide. */
export function buildContactPhoneHref(e164) {
  return formatContactPhone(e164) === null ? null : `tel:${e164}`;
}

/** Adresse e-mail publique de contact. */
export const CONTACT_EMAIL = "mytablino@gmail.com";

/** Lien d'écriture ; null si l'adresse est mal formée (aucun espace, « ? », « & » ni « # »). */
export function buildContactEmailHref(email) {
  if (typeof email !== "string" || !/^[a-z0-9._+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(email)) return null;
  return `mailto:${email}`;
}
