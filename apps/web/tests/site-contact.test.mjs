import assert from "node:assert/strict";
import test from "node:test";
import {
  CONTACT_EMAIL,
  CONTACT_PHONE_E164,
  buildContactEmailHref,
  buildContactPhoneHref,
  formatContactPhone,
} from "../src/lib/site-contact.mjs";

test("téléphone du pied de page : format lisible et lien d'appel", () => {
  assert.equal(CONTACT_PHONE_E164, "+22654154862");
  assert.equal(formatContactPhone(CONTACT_PHONE_E164), "+226 54 15 48 62");
  assert.equal(buildContactPhoneHref(CONTACT_PHONE_E164), "tel:+22654154862");
});

test("téléphone invalide : ni affichage ni lien", () => {
  for (const value of ["", "54154862", "+2265415486", "+225541548620", "+226 54 15 48 62", null, undefined, 22654154862]) {
    assert.equal(formatContactPhone(value), null);
    assert.equal(buildContactPhoneHref(value), null);
  }
});

test("e-mail du pied de page : lien d'écriture", () => {
  assert.equal(CONTACT_EMAIL, "mytablino@gmail.com");
  assert.equal(buildContactEmailHref(CONTACT_EMAIL), "mailto:mytablino@gmail.com");
});

test("e-mail mal formé : aucun lien", () => {
  for (const value of ["", "mytablino", "mytablino@", "@gmail.com", "a b@gmail.com", "a@gmail.com?cc=x@y.z", "a@gmail", null, undefined, 42]) {
    assert.equal(buildContactEmailHref(value), null);
  }
});
