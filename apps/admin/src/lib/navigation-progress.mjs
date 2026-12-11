// Barre de chargement en haut de page (demande de M-Y du 05/12) : retour visible dès le clic
// sur un lien, avant que la page suivante n'arrive. Fonction pure, testée.

/**
 * Vrai si le clic sur ce lien lance une navigation interne vers une autre page.
 * Faux : autre site, nouvel onglet, touche de modification, téléchargement, même page,
 * ancre seule, ou route /api/.
 * @param {{ href: unknown, currentHref: unknown, button: unknown, modified: unknown, target: unknown, download: unknown }} input
 */
export function shouldStartNavigationProgress(input) {
  if (input.button !== 0 || input.modified === true || input.download === true) return false;
  if (typeof input.target === "string" && input.target !== "" && input.target !== "_self") return false;
  if (typeof input.href !== "string" || typeof input.currentHref !== "string") return false;
  let next;
  let current;
  try {
    next = new URL(input.href);
    current = new URL(input.currentHref);
  } catch {
    return false;
  }
  if (next.protocol !== "http:" && next.protocol !== "https:") return false;
  if (next.origin !== current.origin) return false;
  if (next.pathname === current.pathname) return false;
  if (next.pathname.startsWith("/api/")) return false;
  return true;
}
