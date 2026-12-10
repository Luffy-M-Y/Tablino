import { NextRequest, NextResponse } from "next/server";
import { consumeOauthTransferCode, createStudentSession, db, schema, eq } from "@tablino/db";
import { getSessionCookieConfig } from "@tablino/auth";
import { getCurrentUniversityIdOrNull } from "@/lib/university";
import { getReturnCode, resolveReturnDecision, resolveSessionAllowed } from "@/lib/auth-central-return.mjs";
import {
  getOauthReturnBindingCookieOptions,
  OAUTH_RETURN_BINDING_COOKIE_NAME,
  OAUTH_RETURN_BINDING_PARAM,
  verifyOauthReturnCode,
} from "@/lib/oauth-return-binding.mjs";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
};

function cleanRedirect(path: string) {
  const response = new NextResponse(null, {
    status: 307,
    headers: { ...NO_STORE_HEADERS, Location: path },
  });
  // La liaison sert une seule fois, quelle que soit l'issue.
  response.cookies.set(OAUTH_RETURN_BINDING_COOKIE_NAME, "", {
    ...getOauthReturnBindingCookieOptions(process.env.NODE_ENV === "production"),
    maxAge: 0,
  });
  return response;
}

export async function GET(request: NextRequest) {
  const code = getReturnCode(request.nextUrl.searchParams);

  // Le code n'est accepté que par le navigateur qui a lancé la connexion (cookie de liaison).
  // Refus AVANT toute consommation : un lien ouvert ailleurs ne fait rien.
  const bound = code !== null && verifyOauthReturnCode({
    code,
    binding: request.cookies.get(OAUTH_RETURN_BINDING_COOKIE_NAME)?.value,
    signature: request.nextUrl.searchParams.get(OAUTH_RETURN_BINDING_PARAM),
    secret: process.env.NEXTAUTH_SECRET,
  });
  if (!bound) return cleanRedirect("/connexion");

  let universityId: string | null = null;
  try {
    universityId = await getCurrentUniversityIdOrNull();
  } catch {
    // universityId reste null → décision générique
  }

  let consumeResult: { userId: string } | null = null;
  if (code !== null && universityId !== null) {
    try {
      consumeResult = await consumeOauthTransferCode({ code, universityId });
    } catch {
      // consumeResult reste null → décision générique
    }
  }

  const decision = resolveReturnDecision({ code, universityId, consumeResult });
  if (decision.action === "redirect") {
    return cleanRedirect(decision.path);
  }

  // Refuse un utilisateur révoqué, de mauvais rôle ou d'une autre université avant de créer la session.
  let userFound = false;
  let revokedAt: Date | null = null;
  let role: string | null = null;
  let userUniversityId: string | null = null;
  try {
    const rows = await db
      .select({
        revokedAt: schema.users.revokedAt,
        role: schema.users.role,
        universityId: schema.users.universityId,
      })
      .from(schema.users)
      .where(eq(schema.users.id, decision.userId))
      .limit(1);
    if (rows.length > 0) {
      userFound = true;
      revokedAt = rows[0].revokedAt;
      role = rows[0].role;
      userUniversityId = rows[0].universityId;
    }
  } catch {
    return cleanRedirect("/connexion");
  }

  const sessionAllowed = resolveSessionAllowed({
    userFound,
    revokedAt,
    role,
    userUniversityId,
    hostUniversityId: universityId,
  });
  if (!sessionAllowed.allowed) {
    return cleanRedirect("/connexion");
  }

  // Crée une nouvelle session tenant avec le même nom et attributs de cookie.
  let session;
  try {
    session = await createStudentSession(decision.userId);
  } catch {
    return cleanRedirect("/connexion");
  }

  const config = getSessionCookieConfig("web");
  const response = cleanRedirect("/");
  response.cookies.set(config.name, session.sessionToken, {
    ...config.options,
    expires: session.expires,
  });
  return response;
}
