// Installation de la plateforme étudiante en appli (PWA), une appli par université.
// Chaque université a sa propre adresse ({slug}.{domaine}) : l'appli installée s'ouvre toujours dessus.

const APP_NAME = "MyTablino";

/**
 * @param {unknown} value
 * @returns {string}
 */
function cleanText(value) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

/**
 * Nom de l'appli : « MyTablino-SIGLE » (demande de M-Y du 29/11), « MyTablino » sans sigle.
 * @param {string} acronym
 * @returns {string}
 */
function buildAppName(acronym) {
  return acronym.length > 0 ? `${APP_NAME}-${acronym}` : APP_NAME;
}

/**
 * Manifeste propre à une université : « MyTablino-SIGLE », ouverture sur « / ».
 * Sans nom d'université, aucun manifeste.
 * @param {{ name: unknown, acronym: unknown }} university
 * @returns {Record<string, unknown> | null}
 */
export function buildUniversityWebAppManifest(university) {
  const name = cleanText(university.name);
  if (name.length === 0) return null;
  const appName = buildAppName(cleanText(university.acronym));
  return {
    id: "/",
    name: appName,
    short_name: appName,
    description: "Cours et devoirs de votre université, sur MyTablino.",
    lang: "fr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#1d4ed8",
    orientation: "portrait",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

/**
 * Plateforme pour la page /installer. L'iPad récent se présente comme un Mac : on le
 * reconnaît à son écran tactile.
 * @param {{ userAgent: unknown, maxTouchPoints: unknown }} navigatorInfo
 * @returns {"ios" | "android" | "other"}
 */
export function detectInstallPlatform({ userAgent, maxTouchPoints }) {
  const agent = typeof userAgent === "string" ? userAgent : "";
  const touchPoints = typeof maxTouchPoints === "number" ? maxTouchPoints : 0;
  if (/iPhone|iPad|iPod/.test(agent)) return "ios";
  if (/Macintosh/.test(agent) && touchPoints > 1) return "ios";
  if (/Android/.test(agent)) return "android";
  return "other";
}
