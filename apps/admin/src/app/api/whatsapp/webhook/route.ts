import { confirmPayoutPhoneFromWhatsapp } from "@tablino/db";
import {
  extractWhatsappVerificationMessages,
  hashPayoutPhone,
  hashPayoutPhoneCode,
  readLimitedText,
  readWhatsappSubscriptionChallenge,
  verifyWhatsappSignature,
} from "@/lib/payout-phone-verification.mjs";

const NO_STORE = { "Cache-Control": "no-store" } as const;
/** Une notification WhatsApp est petite : au-delà, refus sans lecture complète. */
const MAX_BODY_BYTES = 64 * 1024;

// Webhook WhatsApp (accord du 03/12) : vérification du numéro Mobile Money d'une université.
// GET : abonnement du webhook par Meta (WHATSAPP_VERIFY_TOKEN).
// POST : notification signée par Meta (WHATSAPP_APP_SECRET) ; seuls les messages
// « MYTABLINO <6 chiffres> » venant d'un numéro +226 sont lus. MyTablino n'envoie rien.
export async function GET(request: Request) {
  const challenge = readWhatsappSubscriptionChallenge(new URL(request.url).searchParams, process.env.WHATSAPP_VERIFY_TOKEN);
  if (challenge === null) return new Response(null, { status: 403, headers: NO_STORE });
  return new Response(challenge, { status: 200, headers: { ...NO_STORE, "Content-Type": "text/plain; charset=utf-8" } });
}

export async function POST(request: Request) {
  const appSecret = process.env.WHATSAPP_APP_SECRET;
  if (!appSecret) return new Response(null, { status: 503, headers: NO_STORE });

  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return new Response(null, { status: 413, headers: NO_STORE });
  }
  // Lecture en flux coupée à 64 Ko, même sans Content-Length (envoi par morceaux).
  const rawBody = await readLimitedText(request.body, MAX_BODY_BYTES);
  if (rawBody === null) {
    return new Response(null, { status: 413, headers: NO_STORE });
  }
  if (!verifyWhatsappSignature(rawBody, request.headers.get("x-hub-signature-256"), appSecret)) {
    return new Response(null, { status: 401, headers: NO_STORE });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return new Response(null, { status: 400, headers: NO_STORE });
  }

  const keyHex = process.env.PAYOUT_ENCRYPTION_KEY;
  let confirmed = 0;
  try {
    for (const message of extractWhatsappVerificationMessages(payload)) {
      const phoneHash = hashPayoutPhone(message.phone, keyHex);
      const codeHash = hashPayoutPhoneCode(message.code, keyHex);
      if (phoneHash === null || codeHash === null) continue;
      confirmed += await confirmPayoutPhoneFromWhatsapp({ phoneHash, codeHash });
    }
  } catch {
    // Erreur de base : Meta renverra la notification plus tard.
    console.warn(JSON.stringify({ code: "whatsapp_webhook_db_error" }));
    return new Response(null, { status: 500, headers: NO_STORE });
  }
  if (confirmed > 0) console.info(JSON.stringify({ code: "payout_phone_verified", count: confirmed }));
  // Toute notification signée est acquittée (statuts, autres messages) : Meta ne la renvoie pas.
  return new Response(null, { status: 200, headers: NO_STORE });
}
