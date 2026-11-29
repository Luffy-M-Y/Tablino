// Pages légales du site (domaine racine) : chemins, éditeur et garde de mise en ligne.

/** Pages légales servies sur le domaine racine, dans l'ordre d'affichage. */
export const LEGAL_PAGES = Object.freeze([
  Object.freeze({ path: "/mentions-legales", label: "Mentions légales" }),
  Object.freeze({ path: "/confidentialite", label: "Confidentialité" }),
  Object.freeze({ path: "/cookies", label: "Cookies" }),
  Object.freeze({ path: "/conditions", label: "Conditions d’utilisation" }),
]);

const LEGAL_PAGE_PATHS = new Set(LEGAL_PAGES.map((page) => page.path));

/**
 * Éditeur du site et responsable du traitement (loi 001-2021/AN, art. 16).
 * SEULE constante à remplir avant la mise en ligne : tant qu'un champ vaut null,
 * le proxy refuse de servir le site en production (503).
 */
export const LEGAL_PUBLISHER = Object.freeze({
  /** Nom de la personne physique ou dénomination de l'entreprise. */
  name: null,
  /** « Personne physique » ou forme de l'entreprise (SARL, SAS…). */
  legalForm: null,
  /** Adresse postale complète. */
  address: null,
  /** RCCM et IFU pour une entreprise ; pièce d'identité exclue (jamais publiée). */
  registration: null,
  /** Directeur de la publication (personne physique). */
  publicationDirector: null,
  /** Hébergeur du serveur : dénomination et adresse. */
  hostName: null,
  hostAddress: null,
});

/** Texte affiché à la place d'un champ non rempli. */
export const LEGAL_PLACEHOLDER = "à compléter";

/** Vrai si chaque champ de l'éditeur est une chaîne non vide. */
export function isLegalPublisherComplete(publisher) {
  if (publisher === null || typeof publisher !== "object") return false;
  const values = Object.values(publisher);
  return values.length > 0 && values.every((value) => typeof value === "string" && value.trim() !== "");
}

/** 503 en production tant que l'éditeur n'est pas rempli, sinon null. */
export function decideLegalPublisherRefusal(nodeEnv, publisher) {
  if (nodeEnv !== "production") return null;
  return isLegalPublisherComplete(publisher) ? null : 503;
}

/** Vrai pour un chemin de page légale. */
export function isLegalPagePath(pathname) {
  return LEGAL_PAGE_PATHS.has(pathname);
}

const AUTHORITY_PATTERN = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::\d{1,5})?$/i;

/**
 * Adresse absolue d'une page légale sur le domaine racine (liens depuis l'hôte d'une université).
 * @param {{ rootDomain: string | undefined, secure: boolean, path: string }} options
 * @returns {string | null}
 */
export function buildLegalPageUrl({ rootDomain, secure, path }) {
  if (typeof rootDomain !== "string" || !AUTHORITY_PATTERN.test(rootDomain)) return null;
  if (!isLegalPagePath(path)) return null;
  return `${secure ? "https" : "http"}://${rootDomain.toLowerCase()}${path}`;
}
