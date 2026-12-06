import assert from "node:assert/strict";
import test from "node:test";
import { sendPayoutPhoneManualRequestAlertEmail, sendPayoutPhoneVerifiedEmail } from "../src/index";

type Payload = { to: Array<{ email: string }>; subject: string; htmlContent: string; textContent: string };

async function captureEmail(send: () => Promise<void>): Promise<Payload> {
  const previousApiKey = process.env.BREVO_API_KEY;
  const previousSender = process.env.BREVO_SENDER_EMAIL;
  const previousFetch = globalThis.fetch;
  let payload: Payload | undefined;
  process.env.BREVO_API_KEY = "test-api-key";
  process.env.BREVO_SENDER_EMAIL = "sender@example.test";
  globalThis.fetch = async (_input, init) => {
    payload = JSON.parse(String(init?.body)) as Payload;
    return new Response(null, { status: 201 });
  };
  try {
    await send();
  } finally {
    globalThis.fetch = previousFetch;
    if (previousApiKey === undefined) delete process.env.BREVO_API_KEY;
    else process.env.BREVO_API_KEY = previousApiKey;
    if (previousSender === undefined) delete process.env.BREVO_SENDER_EMAIL;
    else process.env.BREVO_SENDER_EMAIL = previousSender;
  }
  if (payload === undefined) throw new Error("Email payload was not captured.");
  return payload;
}

test("alerte du siège : université échappée, lien vers Validations, aucun numéro", async () => {
  const payload = await captureEmail(() => sendPayoutPhoneManualRequestAlertEmail(
    "chief@example.test",
    { name: "Univ <b>X</b>", acronym: "UX" },
    "https://sup-admin.example.test/approvals",
  ));
  assert.deepEqual(payload.to, [{ email: "chief@example.test" }]);
  assert.equal(payload.subject, "Numéro Mobile Money à vérifier");
  assert.match(payload.htmlContent, /Univ &lt;b&gt;X&lt;\/b&gt; \(UX\)/);
  assert.match(payload.htmlContent, /href="https:\/\/sup-admin\.example\.test\/approvals"/);
  assert.match(payload.textContent, /Lien d'accès : https:\/\/sup-admin\.example\.test\/approvals/);
  assert.doesNotMatch(payload.htmlContent + payload.textContent, /\+226|\d{8}/);
});

test("alerte du siège sans lien : renvoi vers la console", async () => {
  const payload = await captureEmail(() => sendPayoutPhoneManualRequestAlertEmail("chief@example.test", { name: "U" }, null));
  assert.doesNotMatch(payload.htmlContent, /href=/);
  assert.match(payload.textContent, /page Validations/);
});

test("e-mail à l'université : numéro vérifié, versement et partenariat en attente", async () => {
  const payload = await captureEmail(() => sendPayoutPhoneVerifiedEmail("admin@u.example.test", "Université <U>"));
  assert.deepEqual(payload.to, [{ email: "admin@u.example.test" }]);
  assert.equal(payload.subject, "Votre numéro Mobile Money a été vérifié");
  assert.match(payload.htmlContent, /Université &lt;U&gt;/);
  assert.match(payload.textContent, /accepter les conditions de publication/);
  assert.match(payload.textContent, /Votre part des abonnements sera versée sur ce numéro\./);
  assert.match(payload.htmlContent, /Si votre partenariat n'est pas encore finalisé/);
});
