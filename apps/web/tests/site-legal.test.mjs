import assert from "node:assert/strict";
import test from "node:test";
import {
  LEGAL_PAGES,
  LEGAL_PUBLISHER,
  buildLegalPageUrl,
  decideLegalPublisherRefusal,
  isLegalPagePath,
  isLegalPublisherComplete,
} from "../src/lib/site-legal.mjs";
import { getRootSiteRewritePath } from "../src/lib/root-site.mjs";

const FILLED = Object.freeze({
  name: "Éditeur",
  legalForm: "SARL",
  address: "Ouagadougou",
  registration: "RCCM et IFU",
  publicationDirector: "Directeur",
  hostName: "Hébergeur",
  hostAddress: "Adresse",
});

test("pages légales : quatre chemins exacts", () => {
  assert.deepEqual(LEGAL_PAGES.map((page) => page.path), ["/mentions-legales", "/confidentialite", "/cookies", "/conditions"]);
  for (const path of ["/mentions-legales", "/confidentialite", "/cookies", "/conditions"]) assert.equal(isLegalPagePath(path), true);
  for (const path of ["/", "/vitrine", "/cookies/", "/COOKIES", "/vitrine/cookies", "/conditions?x=1", ""]) assert.equal(isLegalPagePath(path), false);
});

test("éditeur : la constante livrée est incomplète", () => {
  assert.equal(isLegalPublisherComplete(LEGAL_PUBLISHER), false);
});

test("éditeur : complet seulement si chaque champ est une chaîne non vide", () => {
  assert.equal(isLegalPublisherComplete(FILLED), true);
  for (const key of Object.keys(FILLED)) {
    assert.equal(isLegalPublisherComplete({ ...FILLED, [key]: null }), false, key);
    assert.equal(isLegalPublisherComplete({ ...FILLED, [key]: "   " }), false, key);
    assert.equal(isLegalPublisherComplete({ ...FILLED, [key]: 42 }), false, key);
  }
  for (const value of [null, undefined, "x", {}, []]) assert.equal(isLegalPublisherComplete(value), false);
});

test("garde de mise en ligne : 503 en production tant que l'éditeur est incomplet", () => {
  assert.equal(decideLegalPublisherRefusal("production", LEGAL_PUBLISHER), 503);
  assert.equal(decideLegalPublisherRefusal("production", { ...FILLED, address: "" }), 503);
  assert.equal(decideLegalPublisherRefusal("production", FILLED), null);
  assert.equal(decideLegalPublisherRefusal("development", LEGAL_PUBLISHER), null);
  assert.equal(decideLegalPublisherRefusal("test", LEGAL_PUBLISHER), null);
  assert.equal(decideLegalPublisherRefusal(undefined, LEGAL_PUBLISHER), null);
});

test("domaine racine : vitrine et pages légales seules", () => {
  assert.equal(getRootSiteRewritePath("/"), "/vitrine");
  assert.equal(getRootSiteRewritePath("/vitrine"), "/vitrine");
  assert.equal(getRootSiteRewritePath("/mentions-legales"), "/vitrine/mentions-legales");
  assert.equal(getRootSiteRewritePath("/confidentialite"), "/vitrine/confidentialite");
  assert.equal(getRootSiteRewritePath("/cookies"), "/vitrine/cookies");
  assert.equal(getRootSiteRewritePath("/conditions"), "/vitrine/conditions");
  for (const path of ["/connexion", "/inscription", "/vitrine/cookies", "/cookies/", "/admin", "/api/deconnexion"]) {
    assert.equal(getRootSiteRewritePath(path), null, path);
  }
});

test("lien absolu vers une page légale", () => {
  assert.equal(buildLegalPageUrl({ rootDomain: "mytablino.com", secure: true, path: "/confidentialite" }), "https://mytablino.com/confidentialite");
  assert.equal(buildLegalPageUrl({ rootDomain: "localhost:3000", secure: false, path: "/conditions" }), "http://localhost:3000/conditions");
  assert.equal(buildLegalPageUrl({ rootDomain: "MyTablino.com", secure: true, path: "/cookies" }), "https://mytablino.com/cookies");
  assert.equal(buildLegalPageUrl({ rootDomain: "mytablino.com", secure: true, path: "/connexion" }), null);
  for (const rootDomain of [undefined, "", "evil.com/x", "a b.com", "@evil.com", "-x.com"]) {
    assert.equal(buildLegalPageUrl({ rootDomain, secure: true, path: "/cookies" }), null, String(rootDomain));
  }
});
