import {
  canCreatePaymentCheckout,
  decideStudentAccess,
  getStudentPaymentContact,
  PLAN_CONFIG,
  recordPaymentCheckout,
  type Plan,
} from "@tablino/db";
import { NextResponse, type NextRequest } from "next/server";
import { getStudentSessionUser } from "@/lib/authorization";
import { createSasPayCheckout } from "@/lib/saspay";
import {
  buildPaymentReturnUrl,
  createPaymentReferenceToken,
  isSameOriginRequest,
  SASPAY_PROVIDER,
} from "@/lib/saspay-payment.mjs";
import { getPaymentCookieConfig, getPaymentCookieSecret } from "../payment-cookie";

const NO_STORE = { "Cache-Control": "no-store" } as const;
const PLAN: Plan = "premium_pro";

function redirectTo(location: string) {
  // Location relatif : même hôte que la demande (règle 35).
  return new NextResponse(null, { status: 303, headers: { ...NO_STORE, Location: location } });
}

// Lancement du paiement Pro : formulaire POST de /choisir-acces, puis page SasPay.
export async function POST(request: NextRequest) {
  const host = request.headers.get("host");
  if (!isSameOriginRequest(request.headers.get("origin"), host)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403, headers: NO_STORE });
  }

  const user = await getStudentSessionUser();
  if (user === null) return redirectTo("/connexion");
  if (user.universityId === null || decideStudentAccess(user, new Date()) === "revoked") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403, headers: NO_STORE });
  }

  const cookie = getPaymentCookieConfig();
  const returnUrl = buildPaymentReturnUrl(host, cookie.options.secure);
  const secret = getPaymentCookieSecret();
  if (returnUrl === null || secret === undefined) return redirectTo("/choisir-acces?paiement=indisponible");

  let contact;
  try {
    contact = await getStudentPaymentContact(user.id);
  } catch {
    contact = null;
  }
  if (contact === null) return redirectTo("/choisir-acces?paiement=indisponible");

  // Au plus 5 sessions par heure et par étudiant (audit du 09/12, F1) ; erreur de base : refus.
  let allowed;
  try {
    allowed = await canCreatePaymentCheckout({ provider: SASPAY_PROVIDER, userId: user.id, now: new Date() });
  } catch {
    allowed = null;
  }
  if (allowed === null) return redirectTo("/choisir-acces?paiement=indisponible");
  if (!allowed) return redirectTo("/choisir-acces?paiement=limite");

  const amount = PLAN_CONFIG[PLAN].priceXof;
  const checkout = await createSasPayCheckout({
    amount,
    description: "MyTablino Pro (" + PLAN_CONFIG[PLAN].durationDays + " jours)",
    returnUrl,
    customerEmail: contact.email,
    customerName: contact.name,
    metadata: { user_id: user.id, university_id: user.universityId, plan: PLAN },
  });
  if (!checkout.ok) return redirectTo("/choisir-acces?paiement=indisponible");

  // Sans cette ligne, le webhook ne pourrait pas relier le paiement à l'étudiant.
  let recorded;
  try {
    recorded = await recordPaymentCheckout({
      provider: SASPAY_PROVIDER,
      sessionId: checkout.sessionId,
      userId: user.id,
      universityId: user.universityId,
      amountXof: amount,
    });
  } catch {
    recorded = { ok: false } as const;
  }
  if (!recorded.ok) return redirectTo("/choisir-acces?paiement=indisponible");

  const token = createPaymentReferenceToken({ reference: checkout.sessionId, userId: user.id, now: new Date(), secret });
  if (token === null) return redirectTo("/choisir-acces?paiement=indisponible");

  const response = new NextResponse(null, {
    status: 303,
    headers: { ...NO_STORE, Location: checkout.checkoutUrl, "Referrer-Policy": "no-referrer" },
  });
  response.cookies.set(cookie.name, token, cookie.options);
  return response;
}
