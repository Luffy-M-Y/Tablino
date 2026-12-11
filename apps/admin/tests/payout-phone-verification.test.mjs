import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import {
  buildWhatsappVerificationLink,
  extractWhatsappVerificationMessages,
  formatBurkinaPhoneForDisplay,
  generatePayoutPhoneCode,
  hashPayoutPhone,
  hashPayoutPhoneCode,
  parsePayoutPhoneDecisionNotice,
  readLimitedText,
  readWhatsappSubscriptionChallenge,
  verifyWhatsappSignature,
} from "../src/lib/payout-phone-verification.mjs";

const KEY = "0123456789abcdef".repeat(4);
const OTHER_KEY = "fedcba9876543210".repeat(4);

test("empreintes : stables, liées à la clé, numéro +226 et code de 6 chiffres seulement", () => {
  const phone = hashPayoutPhone("+22670000000", KEY);
  assert.match(phone ?? "", /^[0-9a-f]{64}$/);
  assert.equal(hashPayoutPhone("+22670000000", KEY), phone);
  assert.notEqual(hashPayoutPhone("+22670000000", OTHER_KEY), phone);
  assert.notEqual(hashPayoutPhone("+22670000001", KEY), phone);
  // Un code et un numéro de même texte n'ont pas la même empreinte (préfixes séparés).
  assert.notEqual(hashPayoutPhoneCode("123456", KEY), hashPayoutPhone("+22612345678", KEY));
  assert.match(hashPayoutPhoneCode("012345", KEY) ?? "", /^[0-9a-f]{64}$/);
  for (const bad of ["70000000", "+2267000000", "+33612345678", "", null]) {
    assert.equal(hashPayoutPhone(bad, KEY), null, String(bad));
  }
  for (const bad of ["12345", "1234567", "12a456", null]) {
    assert.equal(hashPayoutPhoneCode(bad, KEY), null, String(bad));
  }
  for (const badKey of [undefined, "", "abc", "g".repeat(64)]) {
    assert.equal(hashPayoutPhone("+22670000000", badKey), null);
    assert.equal(hashPayoutPhoneCode("123456", badKey), null);
  }
});

test("code : toujours 6 chiffres", () => {
  for (let index = 0; index < 200; index += 1) {
    assert.match(generatePayoutPhoneCode(), /^\d{6}$/);
  }
});

test("lien WhatsApp : wa.me vers le numéro MyTablino, message « MYTABLINO <code> »", () => {
  assert.equal(buildWhatsappVerificationLink("22670000000", "012345"), "https://wa.me/22670000000?text=MYTABLINO%20012345");
  assert.equal(buildWhatsappVerificationLink("+22670000000", "012345"), "https://wa.me/22670000000?text=MYTABLINO%20012345");
  // Format affiché par Meta : espaces, parenthèses, tirets acceptés.
  assert.equal(buildWhatsappVerificationLink("+1 (555) 123-4567", "012345"), "https://wa.me/15551234567?text=MYTABLINO%20012345");
  assert.equal(buildWhatsappVerificationLink("226 70 00 00 00", "012345"), "https://wa.me/22670000000?text=MYTABLINO%20012345");
  for (const [number, code] of [[undefined, "012345"], ["", "012345"], ["+1 555 ABC 4567", "012345"], ["1234567", "012345"], ["22670000000", "12345"]]) {
    assert.equal(buildWhatsappVerificationLink(number, code), null, `${number} ${code}`);
  }
});

test("signature Meta : sha256 du corps brut avec le secret de l'appli", () => {
  const body = '{"object":"whatsapp_business_account"}';
  const signature = `sha256=${crypto.createHmac("sha256", "secret-app").update(body).digest("hex")}`;
  assert.equal(verifyWhatsappSignature(body, signature, "secret-app"), true);
  assert.equal(verifyWhatsappSignature(`${body} `, signature, "secret-app"), false);
  assert.equal(verifyWhatsappSignature(body, signature, "autre-secret"), false);
  assert.equal(verifyWhatsappSignature(body, signature.replace("sha256=", "sha1="), "secret-app"), false);
  assert.equal(verifyWhatsappSignature(body, "sha256=abc", "secret-app"), false);
  assert.equal(verifyWhatsappSignature(body, null, "secret-app"), false);
  assert.equal(verifyWhatsappSignature(body, signature, ""), false);
  assert.equal(verifyWhatsappSignature(body, signature, undefined), false);
});

test("abonnement du webhook : défi renvoyé seulement avec le bon jeton", () => {
  const params = (values) => new URLSearchParams(values);
  const ok = { "hub.mode": "subscribe", "hub.verify_token": "jeton-123", "hub.challenge": "1158201444" };
  assert.equal(readWhatsappSubscriptionChallenge(params(ok), "jeton-123"), "1158201444");
  assert.equal(readWhatsappSubscriptionChallenge(params({ ...ok, "hub.verify_token": "jeton-124" }), "jeton-123"), null);
  assert.equal(readWhatsappSubscriptionChallenge(params({ ...ok, "hub.mode": "unsubscribe" }), "jeton-123"), null);
  assert.equal(readWhatsappSubscriptionChallenge(params({ ...ok, "hub.challenge": "<script>" }), "jeton-123"), null);
  assert.equal(readWhatsappSubscriptionChallenge(params(ok), ""), null);
  assert.equal(readWhatsappSubscriptionChallenge(params(ok), undefined), null);
});

test("messages : seuls « MYTABLINO <6 chiffres> » en texte depuis un numéro +226 sont gardés", () => {
  const message = (from, body, type = "text") => ({ from, type, text: { body } });
  const payload = {
    object: "whatsapp_business_account",
    entry: [{
      changes: [
        {
          field: "messages",
          value: {
            messages: [
              message("22670000000", "MYTABLINO 012345"),
              message("22671111111", "  mytablino   654321 "),
              message("33612345678", "MYTABLINO 111111"),
              message("22670000000", "MYTABLINO 12345"),
              message("22670000000", "Bonjour MYTABLINO 222222"),
              message("22670000000", "MYTABLINO 333333", "image"),
            ],
          },
        },
        { field: "statuses", value: { messages: [message("22672222222", "MYTABLINO 444444")] } },
      ],
    }],
  };
  assert.deepEqual(extractWhatsappVerificationMessages(payload), [
    { phone: "+22670000000", code: "012345" },
    { phone: "+22671111111", code: "654321" },
  ]);
  assert.deepEqual(extractWhatsappVerificationMessages({ ...payload, object: "page" }), []);
  for (const bad of [null, "texte", {}, { object: "whatsapp_business_account", entry: "x" }]) {
    assert.deepEqual(extractWhatsappVerificationMessages(bad), []);
  }
});

test("messages : 50 au plus par notification", () => {
  const messages = Array.from({ length: 80 }, () => ({ from: "22670000000", type: "text", text: { body: "MYTABLINO 123456" } }));
  const payload = { object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { messages } }] }] };
  assert.equal(extractWhatsappVerificationMessages(payload).length, 50);
});

test("formatBurkinaPhoneForDisplay : +226 suivi de 4 paires, null sinon", () => {
  assert.equal(formatBurkinaPhoneForDisplay("+22670123456"), "+226 70 12 34 56");
  for (const bad of ["70123456", "+2267012345", "+22670123456 ", null, 22670123456]) {
    assert.equal(formatBurkinaPhoneForDisplay(bad), null);
  }
});

test("parsePayoutPhoneDecisionNotice : messages connus seulement", () => {
  assert.equal(parsePayoutPhoneDecisionNotice({ numero: "valide" })?.kind, "success");
  assert.equal(parsePayoutPhoneDecisionNotice({ numero: ["valide-sans-email"] })?.kind, "warning");
  assert.equal(parsePayoutPhoneDecisionNotice({ numero: "refuse" })?.kind, "success");
  assert.equal(parsePayoutPhoneDecisionNotice({ numero: "deja" })?.kind, "error");
  assert.equal(parsePayoutPhoneDecisionNotice({ numero: "erreur" })?.kind, "error");
  for (const bad of [{ numero: "toString" }, { numero: "x" }, {}, undefined]) {
    assert.equal(parsePayoutPhoneDecisionNotice(bad), null);
  }
});

// Audit du 09/12, F2 : le webhook WhatsApp lit le corps en flux, coupé à la limite.
function streamOf(chunks) {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
}

test("readLimitedText : texte UTF-8 jusqu'à la limite, même coupé au milieu d'un caractère", async () => {
  const bytes = Buffer.from("café", "utf8");
  assert.equal(await readLimitedText(streamOf([bytes.subarray(0, 4), bytes.subarray(4)]), 5), "café");
  assert.equal(await readLimitedText(streamOf([Buffer.from("abc")]), 3), "abc");
  assert.equal(await readLimitedText(null, 10), "");
  assert.equal(await readLimitedText(streamOf([]), 10), "");
});

test("readLimitedText : arrêt et null au-delà de la limite, flux sans fin compris", async () => {
  let pulled = 0;
  const endless = new ReadableStream({
    pull(controller) {
      pulled += 1;
      controller.enqueue(Buffer.alloc(1024));
    },
  });
  assert.equal(await readLimitedText(endless, 4096), null);
  assert.ok(pulled <= 6, String(pulled));
  assert.equal(await readLimitedText(streamOf([Buffer.from("abcd")]), 3), null);
});
