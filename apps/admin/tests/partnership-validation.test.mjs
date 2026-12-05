import assert from "node:assert/strict";
import test from "node:test";
import {
  ALLOWED_OPERATORS,
  NOT_MOBILE_PHONE_MESSAGE,
  checkPayoutPhoneForOperator,
  detectBurkinaMobileNetwork,
  validatePartnershipInput,
} from "../src/lib/partnership-validation.mjs";

test("ALLOWED_OPERATORS contains only whitelisted operators", () => {
  assert.deepEqual(ALLOWED_OPERATORS, ["Orange Money", "Moov Money", "Wave"]);
});

test("validatePartnershipInput accepts valid inputs with whitelisted operators", () => {
  const resultOrange = validatePartnershipInput({
    operator: "Orange Money",
    holderName: "Université Joseph Ki-Zerbo",
    acceptContract: true,
    certifyAuthorsConsent: true,
    acceptContentResponsibility: true,
  });
  assert.equal(resultOrange.ok, true);
  if (resultOrange.ok) {
    assert.deepEqual(resultOrange.data, {
      operator: "Orange Money",
      holderName: "Université Joseph Ki-Zerbo",
      acceptContract: true,
      certifyAuthorsConsent: true,
      acceptContentResponsibility: true,
    });
  }

  const resultMoov = validatePartnershipInput({
    operator: "  Moov Money  ",
    holderName: "  Agent Comptable  ",
    acceptContract: "on",
    certifyAuthorsConsent: true,
    acceptContentResponsibility: true,
  });
  assert.equal(resultMoov.ok, true);
  if (resultMoov.ok) {
    assert.deepEqual(resultMoov.data, {
      operator: "Moov Money",
      holderName: "Agent Comptable",
      acceptContract: true,
      certifyAuthorsConsent: true,
      acceptContentResponsibility: true,
    });
  }
});

test("validatePartnershipInput rejects non-whitelisted operator", () => {
  const invalidOps = ["Telecel", "wave", "MTN", "Coris Money", "", null, undefined];
  for (const op of invalidOps) {
    const res = validatePartnershipInput({
      operator: op,
      holderName: "Agent Comptable",
      acceptContract: true,
      certifyAuthorsConsent: true,
      acceptContentResponsibility: true,
    });
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.ok(res.errors.operator);
    }
  }
});

test("validatePartnershipInput enforces holder name length between 2 and 100 after trim", () => {
  const tooShort = ["", " ", "a", "   b   "];
  for (const name of tooShort) {
    const res = validatePartnershipInput({
      operator: "Orange Money",
      holderName: name,
      acceptContract: true,
      certifyAuthorsConsent: true,
      acceptContentResponsibility: true,
    });
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.ok(res.errors.holderName);
    }
  }

  const exactly100 = "a".repeat(100);
  const valid100 = validatePartnershipInput({
    operator: "Orange Money",
    holderName: `  ${exactly100}  `,
    acceptContract: true,
    certifyAuthorsConsent: true,
    acceptContentResponsibility: true,
  });
  assert.equal(valid100.ok, true);

  const tooLong = "a".repeat(101);
  const invalid101 = validatePartnershipInput({
    operator: "Orange Money",
    holderName: tooLong,
    acceptContract: true,
    certifyAuthorsConsent: true,
    acceptContentResponsibility: true,
  });
  assert.equal(invalid101.ok, false);
  if (!invalid101.ok) {
    assert.ok(invalid101.errors.holderName);
  }
});

test("validatePartnershipInput requires contract acceptance", () => {
  const invalidAccept = [false, null, undefined, "", "off", "no"];
  for (const accept of invalidAccept) {
    const res = validatePartnershipInput({
      operator: "Orange Money",
      holderName: "Titulaire Valide",
      acceptContract: accept,
      certifyAuthorsConsent: true,
      acceptContentResponsibility: true,
    });
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.ok(res.errors.acceptContract);
    }
  }
});

test("validatePartnershipInput handles null or non-object input", () => {
  const resNull = validatePartnershipInput(null);
  assert.equal(resNull.ok, false);

  const resUndefined = validatePartnershipInput(undefined);
  assert.equal(resUndefined.ok, false);
});


test("validatePartnershipInput requires both establishment attestations", () => {
  const invalid = [false, null, undefined, "", "off", "no"];
  for (const value of invalid) {
    const withoutConsent = validatePartnershipInput({
      operator: "Orange Money",
      holderName: "Titulaire Valide",
      acceptContract: true,
      certifyAuthorsConsent: value,
      acceptContentResponsibility: true,
    });
    assert.equal(withoutConsent.ok, false);
    if (!withoutConsent.ok) {
      assert.ok(withoutConsent.errors.certifyAuthorsConsent);
      assert.equal(withoutConsent.errors.acceptContentResponsibility, undefined);
    }

    const withoutResponsibility = validatePartnershipInput({
      operator: "Orange Money",
      holderName: "Titulaire Valide",
      acceptContract: "on",
      certifyAuthorsConsent: "on",
      acceptContentResponsibility: value,
    });
    assert.equal(withoutResponsibility.ok, false);
    if (!withoutResponsibility.ok) {
      assert.ok(withoutResponsibility.errors.acceptContentResponsibility);
      assert.equal(withoutResponsibility.errors.certifyAuthorsConsent, undefined);
    }
  }
});

const ORANGE = ["05", "06", "07", "54", "55", "56", "57", "64", "65", "66", "67", "74", "75", "76", "77"];
const MOOV = ["01", "02", "03", "50", "51", "52", "60", "61", "62", "63", "70", "71", "72", "73"];
const TELECEL = ["58", "68", "69", "78", "79"];
const NOT_MOBILE = ["20", "24", "25", "00", "04", "08", "09", "53", "59", "80", "99"];
const phoneWith = (prefix) => `+226${prefix}154862`;

test("detectBurkinaMobileNetwork suit les préfixes ARCEP", () => {
  for (const prefix of ORANGE) assert.equal(detectBurkinaMobileNetwork(phoneWith(prefix)), "orange", prefix);
  for (const prefix of MOOV) assert.equal(detectBurkinaMobileNetwork(phoneWith(prefix)), "moov", prefix);
  for (const prefix of TELECEL) assert.equal(detectBurkinaMobileNetwork(phoneWith(prefix)), "telecel", prefix);
  for (const prefix of NOT_MOBILE) assert.equal(detectBurkinaMobileNetwork(phoneWith(prefix)), null, prefix);
});

test("detectBurkinaMobileNetwork refuse un numéro non normalisé", () => {
  for (const value of ["54154862", "+22654154", "+2265415486", "+226541548620", "+225 54154862", "", null, undefined, 54154862]) {
    assert.equal(detectBurkinaMobileNetwork(value), null, String(value));
  }
});

test("checkPayoutPhoneForOperator : Orange Money exige un numéro Orange", () => {
  for (const prefix of ORANGE) assert.equal(checkPayoutPhoneForOperator("Orange Money", phoneWith(prefix)), null, prefix);
  for (const prefix of [...MOOV, ...TELECEL]) {
    assert.match(checkPayoutPhoneForOperator("Orange Money", phoneWith(prefix)) ?? "", /pas un numéro Orange/, prefix);
  }
});

test("checkPayoutPhoneForOperator : Moov Money exige un numéro Moov", () => {
  for (const prefix of MOOV) assert.equal(checkPayoutPhoneForOperator("Moov Money", phoneWith(prefix)), null, prefix);
  for (const prefix of [...ORANGE, ...TELECEL]) {
    assert.match(checkPayoutPhoneForOperator("Moov Money", phoneWith(prefix)) ?? "", /pas un numéro Moov/, prefix);
  }
});

test("checkPayoutPhoneForOperator : Wave accepte tout numéro mobile du Burkina", () => {
  for (const prefix of [...ORANGE, ...MOOV, ...TELECEL]) {
    assert.equal(checkPayoutPhoneForOperator("Wave", phoneWith(prefix)), null, prefix);
  }
});

test("checkPayoutPhoneForOperator refuse le fixe, un préfixe inconnu et un opérateur inconnu", () => {
  for (const operator of ALLOWED_OPERATORS) {
    for (const prefix of NOT_MOBILE) {
      assert.equal(checkPayoutPhoneForOperator(operator, phoneWith(prefix)), NOT_MOBILE_PHONE_MESSAGE, `${operator} ${prefix}`);
    }
    assert.equal(checkPayoutPhoneForOperator(operator, "54154862"), NOT_MOBILE_PHONE_MESSAGE, operator);
  }
  for (const operator of ["", "wave", "Telecel", "MTN", null, undefined]) {
    assert.equal(checkPayoutPhoneForOperator(operator, phoneWith("54")), "Choisissez l’opérateur Mobile Money.", String(operator));
  }
  assert.equal(NOT_MOBILE_PHONE_MESSAGE, "Ce numéro n’est pas un numéro mobile du Burkina Faso.");
});

test("validatePartnershipInput accepte Wave", () => {
  const result = validatePartnershipInput({
    operator: "Wave",
    holderName: "Agent Comptable",
    acceptContract: true,
    certifyAuthorsConsent: true,
    acceptContentResponsibility: true,
  });
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.data.operator, "Wave");
});
