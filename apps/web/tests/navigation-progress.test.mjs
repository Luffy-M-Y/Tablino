import assert from "node:assert/strict";
import test from "node:test";
import { shouldStartNavigationProgress } from "../src/lib/navigation-progress.mjs";

const base = {
  href: "https://ist.mytablino.com/cours",
  currentHref: "https://ist.mytablino.com/",
  button: 0,
  modified: false,
  target: "",
  download: false,
};

test("shouldStartNavigationProgress : lien interne vers une autre page → barre", () => {
  assert.equal(shouldStartNavigationProgress(base), true);
  assert.equal(shouldStartNavigationProgress({ ...base, target: "_self" }), true);
  assert.equal(shouldStartNavigationProgress({ ...base, href: "https://ist.mytablino.com/cours?page=2" }), true);
});

test("shouldStartNavigationProgress : nouvel onglet, touche, autre bouton, téléchargement → rien", () => {
  for (const change of [
    { target: "_blank" },
    { target: "autre" },
    { modified: true },
    { button: 1 },
    { button: 2 },
    { download: true },
  ]) {
    assert.equal(shouldStartNavigationProgress({ ...base, ...change }), false, JSON.stringify(change));
  }
});

test("shouldStartNavigationProgress : autre site, même page, ancre, /api/, adresse illisible → rien", () => {
  for (const change of [
    { href: "https://sup-admin.mytablino.com/cours" },
    { href: "http://ist.mytablino.com/cours" },
    { href: "https://ist.mytablino.com/" },
    { href: "https://ist.mytablino.com/?onglet=2" },
    { href: "https://ist.mytablino.com/#haut" },
    { href: "https://ist.mytablino.com/api/deconnexion" },
    { href: "mailto:contact@example.com" },
    { href: "pas une adresse" },
    { href: null },
    { currentHref: undefined },
  ]) {
    assert.equal(shouldStartNavigationProgress({ ...base, ...change }), false, JSON.stringify(change));
  }
});
