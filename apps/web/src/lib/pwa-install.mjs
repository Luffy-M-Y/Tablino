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
    // Écran natif d'Android au bleu du logo : l'animation d'ouverture le prolonge sans flash blanc.
    background_color: "#051d52",
    theme_color: "#1d4ed8",
    orientation: "portrait",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // L'appli se déclare elle-même : /installer demande au navigateur si elle est déjà
    // installée (getInstalledRelatedApps, accord du 03/12). Adresse lue depuis celle du manifeste.
    related_applications: [{ platform: "webapp", url: "/manifest.webmanifest" }],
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

/**
 * Navigateur, pour l'aide de /installer (accord du 03/12). Brave a le même agent que Chrome :
 * il est reconnu par navigator.brave (isBrave).
 * @param {{ userAgent: unknown, isBrave: unknown }} navigatorInfo
 * @returns {"chrome" | "brave" | "edge" | "samsung" | "opera" | "firefox" | "miui" | "other"}
 */
export function detectInstallBrowser({ userAgent, isBrave }) {
  const agent = typeof userAgent === "string" ? userAgent : "";
  if (isBrave === true) return "brave";
  if (/SamsungBrowser\//.test(agent)) return "samsung";
  if (/Edg(A|iOS)?\//.test(agent)) return "edge";
  if (/OPR\/|Opera/.test(agent)) return "opera";
  if (/Firefox\/|FxiOS\//.test(agent)) return "firefox";
  // Navigateur Mi (Xiaomi) : son agent contient aussi « Chrome/ » (accord du 03/12).
  if (/MiuiBrowser\//.test(agent)) return "miui";
  if (/Chrome\/|CriOS\//.test(agent)) return "chrome";
  return "other";
}

const SHORTCUT_BROWSER_NAMES = Object.freeze({
  brave: "Brave",
  edge: "Edge",
  samsung: "Samsung Internet",
  opera: "Opera",
});

/**
 * Nom du navigateur pour l'étape d'aide « Raccourcis sur l'écran d'accueil », ou null :
 * Android hors Chrome seulement (Chrome Android crée une vraie appli, sans raccourci).
 * @param {"ios" | "android" | "other"} platform
 * @param {string} browser
 * @returns {string | null}
 */
export function shortcutPermissionBrowserName(platform, browser) {
  if (platform !== "android") return null;
  return Object.hasOwn(SHORTCUT_BROWSER_NAMES, browser) ? SHORTCUT_BROWSER_NAMES[browser] : null;
}

const CHROME_OFFER_BROWSERS = new Set(["brave", "edge", "samsung", "opera", "firefox", "miui"]);

/**
 * Vrai si /installer propose « Ouvrir dans Chrome » (accord du 03/12) : Android hors Chrome.
 * @param {"ios" | "android" | "other"} platform
 * @param {string} browser
 * @returns {boolean}
 */
export function shouldOfferChrome(platform, browser) {
  return platform === "android" && CHROME_OFFER_BROWSERS.has(browser);
}

/**
 * Lien intent Android qui rouvre la page dans Chrome ; sans Chrome, le navigateur revient
 * sur la même page (browser_fallback_url). Adresse https sans identifiants seulement.
 * @param {unknown} pageUrl
 * @returns {string | null}
 */
export function buildChromeIntentUrl(pageUrl) {
  if (typeof pageUrl !== "string") return null;
  let url;
  try {
    url = new URL(pageUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "") return null;
  const target = `${url.host}${url.pathname}${url.search}`;
  const fallback = encodeURIComponent(`https://${target}`);
  return `intent://${target}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${fallback};end`;
}
