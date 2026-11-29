import assert from "node:assert/strict";
import test from "node:test";
import { buildUniversityWebAppManifest, detectInstallPlatform } from "../src/lib/pwa-install.mjs";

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
