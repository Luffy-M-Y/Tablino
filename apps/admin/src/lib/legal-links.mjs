// Liens vers les pages légales du site (domaine racine du web, STUDENT_ROOT_DOMAIN).
// Mêmes chemins que apps/web/src/lib/site-legal.mjs (LEGAL_PAGES).

export const LEGAL_LINK_PATHS = Object.freeze({
  conditions: "/conditions",
  privacy: "/confidentialite",
});

const AUTHORITY_PATTERN = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::\d{1,5})?$/i;
const ALLOWED_PATHS = new Set(Object.values(LEGAL_LINK_PATHS));

/**
 * Adresse absolue d'une page légale, ou null si le domaine ou le chemin n'est pas valide.
 * @param {{ studentRootDomain: string | undefined, secure: boolean, path: string }} options
 * @returns {string | null}
 */
export function buildLegalLinkUrl({ studentRootDomain, secure, path }) {
  if (typeof studentRootDomain !== "string" || !AUTHORITY_PATTERN.test(studentRootDomain)) return null;
  if (!ALLOWED_PATHS.has(path)) return null;
  return `${secure ? "https" : "http"}://${studentRootDomain.toLowerCase()}${path}`;
}
