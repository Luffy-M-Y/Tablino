import assert from "node:assert/strict";
import test from "node:test";
import { CONTACT_PHONE_E164, buildContactPhoneHref, formatContactPhone } from "../src/lib/site-contact.mjs";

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
