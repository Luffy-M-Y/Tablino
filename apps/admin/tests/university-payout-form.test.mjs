import assert from "node:assert/strict";
import test from "node:test";
import {
  formatPayoutDateTimeValue,
  formatPayoutHistoryLabel,
  parseUniversityPayoutForm,
  universityPayoutRefusalMessage,
} from "../src/lib/university-payout-form.mjs";

const valid = { amount: "12 500", reference: "  MP241205.1130.A12345 ", transferredAt: "2026-12-05T11:30" };

test("parseUniversityPayoutForm : montant avec espaces, référence nettoyée, date lue en UTC", () => {
  assert.deepEqual(parseUniversityPayoutForm(valid), {
    ok: true,
    amountXof: 12500,
    operatorReference: "MP241205.1130.A12345",
    transferredAt: new Date("2026-12-05T11:30:00.000Z"),
  });
  const nbsp = parseUniversityPayoutForm({ ...valid, amount: "1 000 000" });
  assert.equal(nbsp.ok && nbsp.amountXof, 1000000);
});

test("parseUniversityPayoutForm : montant invalide refusé", () => {
  for (const amount of ["", "0", "000", "-5", "12,5", "12.5", "abc", "1234567890", null, 500]) {
    assert.deepEqual(parseUniversityPayoutForm({ ...valid, amount }), {
      ok: false,
      message: "Indiquez un montant en francs CFA, sans virgule.",
    });
  }
});

test("parseUniversityPayoutForm : référence vide refusée", () => {
  for (const reference of ["", "   ", null]) {
    assert.deepEqual(parseUniversityPayoutForm({ ...valid, reference }), {
      ok: false,
      message: "Indiquez la référence du SMS de l’opérateur.",
    });
  }
});

test("parseUniversityPayoutForm : date absente ou impossible refusée", () => {
  for (const transferredAt of ["", "2026-12-05", "2026-02-30T10:00", "2026-12-05T24:00", "2026-12-05T10:60", "05/12/2026 10:00", null]) {
    assert.deepEqual(parseUniversityPayoutForm({ ...valid, transferredAt }), {
      ok: false,
      message: "Indiquez la date et l’heure du transfert.",
    });
  }
});

test("formatPayoutDateTimeValue : valeur du champ en UTC, vide si date invalide", () => {
  assert.equal(formatPayoutDateTimeValue(new Date("2026-12-05T08:07:09.000Z")), "2026-12-05T08:07");
  assert.equal(formatPayoutDateTimeValue(new Date("invalid")), "");
  assert.equal(formatPayoutDateTimeValue("2026-12-05"), "");
});

test("universityPayoutRefusalMessage : chaque refus a son message, inconnu → message générique", () => {
  for (const reason of [
    "invalid_input",
    "not_authorized",
    "university_not_found",
    "no_payout_details",
    "phone_not_verified",
    "exceeds_balance",
    "duplicate_reference",
  ]) {
    const message = universityPayoutRefusalMessage(reason);
    assert.notEqual(message, "Versement non enregistré. Réessayez.", reason);
    assert.ok(message.length > 10, reason);
  }
  assert.equal(universityPayoutRefusalMessage("toString"), "Versement non enregistré. Réessayez.");
  assert.equal(universityPayoutRefusalMessage(null), "Versement non enregistré. Réessayez.");
});

test("formatPayoutHistoryLabel : singulier pour 1, pluriel sinon, nombre invalide → 0", () => {
  assert.equal(formatPayoutHistoryLabel(1), "Voir le versement (1)");
  assert.equal(formatPayoutHistoryLabel(3), "Voir les versements (3)");
  for (const value of [0, -2, 1.5, Number.NaN, "4", null]) {
    assert.equal(formatPayoutHistoryLabel(value), "Voir les versements (0)", String(value));
  }
});
