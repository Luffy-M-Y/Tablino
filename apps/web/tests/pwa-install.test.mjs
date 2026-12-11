import assert from "node:assert/strict";
import test from "node:test";
import {
  buildChromeIntentUrl,
  buildUniversityWebAppManifest,
  detectInstallBrowser,
  detectInstallPlatform,
  shortcutPermissionBrowserName,
  shouldOfferChrome,
} from "../src/lib/pwa-install.mjs";

test("manifeste : nom « MyTablino-SIGLE », ouverture sur /", () => {
  const manifest = buildUniversityWebAppManifest({ name: "  Institut  Supérieur de Communication ", acronym: " ISCOM " });
  assert.equal(manifest?.name, "MyTablino-ISCOM");
  assert.equal(manifest?.short_name, "MyTablino-ISCOM");
  assert.equal(manifest?.id, "/");
  assert.equal(manifest?.start_url, "/");
  assert.equal(manifest?.scope, "/");
  assert.equal(manifest?.display, "standalone");
  assert.equal(manifest?.description, "Cours et devoirs de votre université, sur MyTablino.");
  assert.equal(Array.isArray(manifest?.icons) && manifest.icons.length, 3);
  assert.equal(manifest?.background_color, "#051d52");
  assert.deepEqual(manifest?.related_applications, [{ platform: "webapp", url: "/manifest.webmanifest" }]);
});

test("manifeste : sans sigle (absent, vide, non texte), nom « MyTablino »", () => {
  for (const acronym of [null, undefined, "", "   ", 42]) {
    const manifest = buildUniversityWebAppManifest({ name: "Université de Ouagadougou", acronym });
    assert.equal(manifest?.name, "MyTablino");
    assert.equal(manifest?.short_name, "MyTablino");
  }
});

test("manifeste : nom absent ou vide → aucun manifeste", () => {
  for (const name of [null, undefined, "", "   ", 42]) {
    assert.equal(buildUniversityWebAppManifest({ name, acronym: "X" }), null);
  }
});

test("plateforme : iPhone, iPad récent (Mac tactile), Android, autres", () => {
  assert.equal(detectInstallPlatform({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", maxTouchPoints: 5 }), "ios");
  assert.equal(detectInstallPlatform({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", maxTouchPoints: 5 }), "ios");
  assert.equal(detectInstallPlatform({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", maxTouchPoints: 0 }), "other");
  assert.equal(detectInstallPlatform({ userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8)", maxTouchPoints: 5 }), "android");
  assert.equal(detectInstallPlatform({ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)", maxTouchPoints: 0 }), "other");
  assert.equal(detectInstallPlatform({ userAgent: undefined, maxTouchPoints: undefined }), "other");
});

const CHROME_ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

test("navigateur : Brave par navigator.brave, Samsung, Edge, Opera, Firefox, Chrome, autre", () => {
  assert.equal(detectInstallBrowser({ userAgent: CHROME_ANDROID, isBrave: true }), "brave");
  assert.equal(detectInstallBrowser({ userAgent: CHROME_ANDROID, isBrave: false }), "chrome");
  assert.equal(detectInstallBrowser({ userAgent: `${CHROME_ANDROID} SamsungBrowser/26.0`, isBrave: false }), "samsung");
  assert.equal(detectInstallBrowser({ userAgent: `${CHROME_ANDROID} EdgA/131.0`, isBrave: false }), "edge");
  assert.equal(detectInstallBrowser({ userAgent: "Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36 Edg/131.0", isBrave: false }), "edge");
  assert.equal(detectInstallBrowser({ userAgent: `${CHROME_ANDROID} OPR/85.0`, isBrave: false }), "opera");
  assert.equal(detectInstallBrowser({ userAgent: "Mozilla/5.0 (Windows NT 10.0; rv:145.0) Gecko/20100101 Firefox/145.0", isBrave: false }), "firefox");
  assert.equal(detectInstallBrowser({ userAgent: "Mozilla/5.0 (Android 14; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0", isBrave: false }), "firefox");
  assert.equal(detectInstallBrowser({ userAgent: `${CHROME_ANDROID} XiaoMi/MiuiBrowser/14.32.1-gn`, isBrave: false }), "miui");
  assert.equal(detectInstallBrowser({ userAgent: "Mozilla/5.0 (Macintosh) Version/18.0 Safari/605.1.15", isBrave: false }), "other");
  assert.equal(detectInstallBrowser({ userAgent: null, isBrave: "oui" }), "other");
});

test("aide des raccourcis : Android hors Chrome seulement", () => {
  assert.equal(shortcutPermissionBrowserName("android", "brave"), "Brave");
  assert.equal(shortcutPermissionBrowserName("android", "edge"), "Edge");
  assert.equal(shortcutPermissionBrowserName("android", "samsung"), "Samsung Internet");
  assert.equal(shortcutPermissionBrowserName("android", "opera"), "Opera");
  for (const browser of ["chrome", "firefox", "miui", "other", "toString", "__proto__"]) {
    assert.equal(shortcutPermissionBrowserName("android", browser), null, browser);
  }
  for (const platform of ["ios", "other"]) {
    assert.equal(shortcutPermissionBrowserName(platform, "brave"), null, platform);
  }
});

test("Ouvrir dans Chrome : Android hors Chrome seulement", () => {
  for (const browser of ["brave", "edge", "samsung", "opera", "firefox", "miui"]) {
    assert.equal(shouldOfferChrome("android", browser), true, browser);
  }
  for (const browser of ["chrome", "other"]) {
    assert.equal(shouldOfferChrome("android", browser), false, browser);
  }
  assert.equal(shouldOfferChrome("ios", "brave"), false);
  assert.equal(shouldOfferChrome("other", "firefox"), false);
});

test("lien intent Chrome : même page, retour sur la page sans Chrome", () => {
  assert.equal(
    buildChromeIntentUrl("https://iscom.mytablino.com/installer"),
    "intent://iscom.mytablino.com/installer#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=https%3A%2F%2Fiscom.mytablino.com%2Finstaller;end",
  );
  assert.equal(
    buildChromeIntentUrl("https://iscom.mytablino.com/installer?a=1#x"),
    "intent://iscom.mytablino.com/installer?a=1#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=https%3A%2F%2Fiscom.mytablino.com%2Finstaller%3Fa%3D1;end",
  );
  for (const value of ["http://iscom.mytablino.com/installer", "javascript:alert(1)", "https://u:p@iscom.mytablino.com/", "pas une adresse", null]) {
    assert.equal(buildChromeIntentUrl(value), null, String(value));
  }
});
