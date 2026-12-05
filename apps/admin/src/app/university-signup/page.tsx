import Link from "next/link";
import { verifyUniversitySignupToken } from "@tablino/auth";
import { AuthShell, authCardClass, linkClass } from "@/components/auth-ui";
import { LEGAL_LINK_PATHS, buildLegalLinkUrl } from "@/lib/legal-links.mjs";
import { UniversitySignupForm } from "./university-signup-form";

export default async function UniversitySignupPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token : "";
  let payload: ReturnType<typeof verifyUniversitySignupToken> = null;
  let verificationUnavailable = false;

  try {
    payload = token ? verifyUniversitySignupToken(token) : null;
  } catch {
    verificationUnavailable = true;
  }

  // Pages légales : servies par le site (domaine racine des étudiants), comme sur /signup.
  const studentRootDomain = process.env.STUDENT_ROOT_DOMAIN;
  const secure = process.env.NODE_ENV === "production";
  const conditionsUrl = buildLegalLinkUrl({ studentRootDomain, secure, path: LEGAL_LINK_PATHS.conditions });
  const privacyUrl = buildLegalLinkUrl({ studentRootDomain, secure, path: LEGAL_LINK_PATHS.privacy });

  return (
    <AuthShell title="Inscription de votre universit&eacute;" subtitle="Inscrivez votre établissement et publiez vos archives sur MyTablino." wide>
      {payload === null ? (
        <section className={authCardClass}>
          <p role="alert" className="mb-4 text-sm text-[color:var(--color-muted-foreground)]">
            {verificationUnavailable
              ? "La v\u00e9rification du lien est indisponible. Recommencez depuis la connexion admin."
              : "Ce lien d'inscription est absent, invalide ou expir\u00e9. Recommencez depuis la connexion admin."}
          </p>
          <Link href="/login" className={linkClass}>
            Aller &agrave; la connexion admin
          </Link>
        </section>
      ) : (
        <>
          <UniversitySignupForm token={token} email={payload.email} />
          {conditionsUrl && privacyUrl ? (
            <p className="mt-4 text-center text-xs text-[color:var(--color-muted-foreground)]">
              En cr&eacute;ant le compte de votre universit&eacute;, vous acceptez les{" "}
              <a href={conditionsUrl} className="font-semibold underline underline-offset-2">conditions d&rsquo;utilisation</a>{" "}
              et la{" "}
              <a href={privacyUrl} className="font-semibold underline underline-offset-2">politique de confidentialit&eacute;</a>.
            </p>
          ) : null}
        </>
      )}
    </AuthShell>
  );
}
