// Pages légales du site (domaine racine) : chemins, éditeur et garde de mise en ligne.

/** Pages légales servies sur le domaine racine, dans l'ordre d'affichage. */
export const LEGAL_PAGES = Object.freeze([
  Object.freeze({ path: "/mentions-legales", label: "Mentions légales" }),
  Object.freeze({ path: "/confidentialite", label: "Confidentialité" }),
  Object.freeze({ path: "/cookies", label: "Cookies" }),
  Object.freeze({ path: "/conditions", label: "Conditions d’utilisation" }),
]);

const LEGAL_PAGE_PATHS = new Set(LEGAL_PAGES.map((page) => page.path));

// Éditeur et garde de mise en ligne : constante unique partagée avec l'admin.
export {
  LEGAL_PUBLISHER,
  decideLegalPublisherRefusal,
  isLegalPublisherComplete,
} from "@tablino/auth/legal-publisher";

/** Texte affiché à la place d'un champ non rempli. */
export const LEGAL_PLACEHOLDER = "à compléter";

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
