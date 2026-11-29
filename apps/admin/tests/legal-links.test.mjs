import assert from "node:assert/strict";
import test from "node:test";
import { LEGAL_LINK_PATHS, buildLegalLinkUrl } from "../src/lib/legal-links.mjs";

test("liens légaux : adresse absolue sur le domaine des étudiants", () => {
  assert.equal(
    buildLegalLinkUrl({ studentRootDomain: "mytablino.com", secure: true, path: LEGAL_LINK_PATHS.conditions }),
    "https://mytablino.com/conditions",
  );
  assert.equal(
    buildLegalLinkUrl({ studentRootDomain: "Localhost:3000", secure: false, path: LEGAL_LINK_PATHS.privacy }),
    "http://localhost:3000/confidentialite",
  );
});

test("liens légaux : domaine ou chemin invalide refusé", () => {
  for (const studentRootDomain of [undefined, "", "evil.com/x", "a b.com", "@evil.com", "-x.com"]) {
    assert.equal(buildLegalLinkUrl({ studentRootDomain, secure: true, path: "/conditions" }), null, String(studentRootDomain));
  }
  for (const path of ["/connexion", "/conditions/", "", "//evil.com"]) {
    assert.equal(buildLegalLinkUrl({ studentRootDomain: "mytablino.com", secure: true, path }), null, path);
  }
});

test("garde de mise en ligne de l'admin : même constante que le web, 503 en production", async () => {
  const { LEGAL_PUBLISHER, decideLegalPublisherRefusal } = await import("@tablino/auth/legal-publisher");
  const { LEGAL_PUBLISHER: webPublisher } = await import("../../web/src/lib/site-legal.mjs");
  assert.equal(webPublisher, LEGAL_PUBLISHER);
  assert.equal(decideLegalPublisherRefusal("production", LEGAL_PUBLISHER), 503);
  assert.equal(decideLegalPublisherRefusal("development", LEGAL_PUBLISHER), null);
});
