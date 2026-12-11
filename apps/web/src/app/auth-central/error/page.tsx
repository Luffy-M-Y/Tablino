export const instant = false;

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db, schema, eq } from "@tablino/db";
import { AUTH_TRANSACTION_COOKIE_NAME } from "@/lib/auth-central-start.mjs";
import { verifyAuthTransaction } from "@/lib/auth-transaction.mjs";
import { resolveErrorRedirect } from "@/lib/auth-central-error-decision.mjs";
import { RefusalPage } from "@/components/refusal-page";

export default async function AuthCentralErrorPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  // Diagnostic (05/12) : code d'erreur next-auth seul (ex. AccessDenied, OAuthCallback), lettres seulement, 40 caractères au plus.
  const { error } = await searchParams;
  const errorCode = typeof error === "string" && /^[A-Za-z]{1,40}$/.test(error) ? error : null;
  console.warn(JSON.stringify({ event: "auth_central_error", code: errorCode }));

  const cookieStore = await cookies();
  const raw = cookieStore.get(AUTH_TRANSACTION_COOKIE_NAME)?.value ?? "";

  let universityId: string | null = null;
  try {
    universityId = raw
      ? verifyAuthTransaction(raw, { now: new Date(), secret: process.env.NEXTAUTH_SECRET })
      : null;
  } catch {
    universityId = null;
  }

  let slug: string | null = null;
  if (universityId) {
    try {
      const rows = await db
        .select({ slug: schema.universities.slug })
        .from(schema.universities)
        .where(eq(schema.universities.id, universityId))
        .limit(1);
      if (rows.length > 0) slug = rows[0].slug;
    } catch {
      // slug reste null
    }
  }

  const rootDomain = process.env.ROOT_DOMAIN;
  const decision = resolveErrorRedirect({
    universityId,
    slug,
    rootDomain,
    secure: process.env.NODE_ENV === "production",
    errorCode,
  });

  // redirect() hors de tout try/catch.
  if (decision.action === "redirect") {
    redirect(decision.url);
  }

  return (
    <RefusalPage kicker="Accès refusé" title="Erreur de connexion">
      <p>La connexion a &eacute;chou&eacute;. R&eacute;essayez depuis votre universit&eacute;.</p>
    </RefusalPage>
  );
}
