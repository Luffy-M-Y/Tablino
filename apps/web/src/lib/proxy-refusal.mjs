import { isAuthCentralHost } from "./auth-central-host.mjs";
import { inspectUniversityHost } from "./university-host.mjs";

/** Route serveur à serveur, indépendante de l'hôte (webhook SasPay). */
const HOST_INDEPENDENT_PATHS = new Set(["/api/paiement/saspay/webhook"]);

/**
 * Départ et rappel Google de next-auth : servis seulement par l'hôte central, comme dans
 * l'admin (audit du 09/12, F3). Chemin décodé ; s'il est mal encodé, le chemin brut.
 */
function isCentralOnlyAuthPath(pathname) {
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    decoded = pathname;
  }
  return decoded === "/api/auth/signin"
    || decoded.startsWith("/api/auth/signin/")
    || decoded.startsWith("/api/auth/callback/");
}

/**
 * Refus du proxy, sans base de données : 404 pour un hôte mal formé
 * (ni université, ni domaine racine, ni hôte central).
 * Un sous-domaine bien formé sans université reste servi (« Adresse inconnue »).
 * Hors de l'hôte central (s'il est configuré) : départ et rappel Google refusés (404).
 * TRACE n'arrive jamais ici : Next le rejette avant le proxy (mesuré, 500).
 */
export function decideProxyRefusal({ host, pathname, rootDomain, authCentralHost }) {
  if (HOST_INDEPENDENT_PATHS.has(pathname)) return null;
  if (isAuthCentralHost(host, authCentralHost)) return null;
  if (typeof authCentralHost === "string" && authCentralHost !== "" && typeof pathname === "string"
    && isCentralOnlyAuthPath(pathname)) {
    return 404;
  }
  if (typeof rootDomain !== "string" || rootDomain === "") return null;
  return inspectUniversityHost(host, rootDomain).reason === "invalid_host" ? 404 : null;
}
