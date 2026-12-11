import assert from "node:assert/strict";
import test from "node:test";
import {
  buildScanFileName,
  computeScaledSize,
  defaultScanRotation,
  nextScanRotation,
  rotatedSize,
  scanProgressPercent,
  isFooterLine,
  medianOf,
  normalizeBulletWords,
  normalizeHeadingWords,
} from "../src/lib/scan-pages.mjs";

test("keeps small images unchanged", () => {
  assert.deepEqual(computeScaledSize(800, 600), { width: 800, height: 600 });
});

test("scales landscape images", () => {
  assert.deepEqual(computeScaledSize(3200, 1600), { width: 1600, height: 800 });
});

test("scales portrait images", () => {
  assert.deepEqual(computeScaledSize(3000, 4000), { width: 1200, height: 1600 });
});

test("never returns a zero side", () => {
  assert.deepEqual(computeScaledSize(10000, 1), { width: 1600, height: 1 });
});

test("rejects invalid sizes", () => {
  assert.equal(computeScaledSize(0, 100), null);
  assert.equal(computeScaledSize(-5, 100), null);
  assert.equal(computeScaledSize(Number.NaN, 100), null);
  assert.equal(computeScaledSize(Number.POSITIVE_INFINITY, 100), null);
});

test("builds the pdf file name", () => {
  assert.equal(
    buildScanFileName(new Date(Date.UTC(2026, 9, 23, 21, 0, 0))),
    "scan-2026-10-23.pdf",
  );
  assert.equal(
    buildScanFileName(new Date(Date.UTC(2026, 0, 5))),
    "scan-2026-01-05.pdf",
  );
});

test("replaces misread bullets at the start of a line with a dash", () => {
  for (const bullet of ["e", "o", "•", "◦", "●", "▪"]) {
    assert.deepEqual(normalizeBulletWords([bullet, "C'est", "un", "renseignement."]), ["-", "C'est", "un", "renseignement."], bullet);
  }
});

test("keeps lines without a misread bullet unchanged", () => {
  const words = ["La", "connaissance", "e", "o"];
  assert.equal(normalizeBulletWords(words), words);
  assert.deepEqual(normalizeBulletWords(["«", "Bonjour", "»"]), ["«", "Bonjour", "»"]);
  assert.deepEqual(normalizeBulletWords(["E", "majuscule"]), ["E", "majuscule"]);
  assert.deepEqual(normalizeBulletWords(["à", "partir"]), ["à", "partir"]);
});

test("keeps a lone sign and invalid input unchanged", () => {
  assert.deepEqual(normalizeBulletWords(["e"]), ["e"]);
  assert.deepEqual(normalizeBulletWords([]), []);
  assert.equal(normalizeBulletWords(null), null);
});

test("reads a leading « as a hollow bullet only when the paragraph has no closing »", () => {
  assert.deepEqual(normalizeBulletWords(["«", "C'est", "un", "renseignement."], { quoteIsBullet: true }), ["-", "C'est", "un", "renseignement."]);
  assert.deepEqual(normalizeBulletWords(["«", "Bonjour"], { quoteIsBullet: false }), ["«", "Bonjour"]);
  assert.deepEqual(normalizeBulletWords(["«", "Bonjour"]), ["«", "Bonjour"]);
  assert.deepEqual(normalizeBulletWords(["«"], { quoteIsBullet: true }), ["«"]);
  assert.deepEqual(normalizeBulletWords(["Le", "«", "mot"], { quoteIsBullet: true }), ["Le", "«", "mot"]);
});

test("restores a heading numeral read as |.", () => {
  assert.deepEqual(normalizeHeadingWords(["|.", "Généralités"]), ["I.", "Généralités"]);
  assert.deepEqual(normalizeHeadingWords(["1,", "Généralités"]), ["1,", "Généralités"]);
  assert.deepEqual(normalizeHeadingWords(["|."]), ["|."]);
  assert.deepEqual(normalizeHeadingWords(["a", "|."]), ["a", "|."]);
  assert.equal(normalizeHeadingWords(null), null);
});

test("detects a small line at the bottom of the page as a footer", () => {
  // Mesure de la page de référence : 619 px de haut, pied de page à 588 px, 10 px de haut, corps 23 px.
  assert.equal(isFooterLine({ top: 588, height: 10, pageHeight: 619, medianHeight: 23 }), true);
  assert.equal(isFooterLine({ top: 401, height: 10, pageHeight: 619, medianHeight: 23 }), false);
  assert.equal(isFooterLine({ top: 590, height: 23, pageHeight: 619, medianHeight: 23 }), false);
  assert.equal(isFooterLine({ top: 588, height: 10, pageHeight: 619, medianHeight: 0 }), false);
  assert.equal(isFooterLine({ top: Number.NaN, height: 10, pageHeight: 619, medianHeight: 23 }), false);
});

test("computes the median of positive numbers", () => {
  assert.equal(medianOf([23, 10, 24]), 23);
  assert.equal(medianOf([20, 24]), 22);
  assert.equal(medianOf([0, -1, Number.NaN]), 0);
  assert.equal(medianOf(null), 0);
});

test("turns a landscape photo upright and keeps a portrait photo", () => {
  assert.equal(defaultScanRotation(4000, 3000), 90);
  assert.equal(defaultScanRotation(3000, 4000), 0);
  assert.equal(defaultScanRotation(3000, 3000), 0);
  assert.equal(defaultScanRotation(Number.NaN, 10), 0);
});

test("cycles quarter turns clockwise", () => {
  assert.equal(nextScanRotation(0), 90);
  assert.equal(nextScanRotation(90), 180);
  assert.equal(nextScanRotation(180), 270);
  assert.equal(nextScanRotation(270), 0);
});

test("swaps the sides for a quarter turn only", () => {
  assert.deepEqual(rotatedSize(1600, 1200, 90), { width: 1200, height: 1600 });
  assert.deepEqual(rotatedSize(1600, 1200, 270), { width: 1200, height: 1600 });
  assert.deepEqual(rotatedSize(1600, 1200, 180), { width: 1600, height: 1200 });
  assert.deepEqual(rotatedSize(1600, 1200, 0), { width: 1600, height: 1200 });
});

test("computes the overall conversion percentage", () => {
  assert.equal(scanProgressPercent(0, 1, 0), 0);
  assert.equal(scanProgressPercent(0, 1, 0.45), 45);
  assert.equal(scanProgressPercent(1, 4, 0.5), 38);
  assert.equal(scanProgressPercent(4, 4, 0), 100);
  assert.equal(scanProgressPercent(0, 2, 7), 50);
  assert.equal(scanProgressPercent(0, 2, -1), 0);
  assert.equal(scanProgressPercent(0, 0, 0.5), 0);
  assert.equal(scanProgressPercent(Number.NaN, 2, 0.5), 0);
});
