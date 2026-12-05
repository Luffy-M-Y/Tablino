import Link from "next/link";
import { AuthShell, authCardClass, linkClass } from "@/components/auth-ui";
import { getAdminHostContext } from "@/lib/admin-host-context";
import { ADMIN_UNKNOWN_GOOGLE_ACCOUNT_PARAM } from "@/lib/admin-return-url.mjs";
import { LEGAL_LINK_PATHS, buildLegalLinkUrl } from "@/lib/legal-links.mjs";
import { GoogleSignupButton } from "./google-signup-button";
import { SignupForm } from "./signup-form";
import { ClearNoticeParams } from "@/components/clear-notice-params";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ google?: string | string[] }>;
}) {
  const params = await searchParams;
  const unknownGoogleAccount = params.google === ADMIN_UNKNOWN_GOOGLE_ACCOUNT_PARAM;
  const hostContext = await getAdminHostContext();
  const studentRootDomain = process.env.STUDENT_ROOT_DOMAIN;
  const adminRootDomain = process.env.ADMIN_ROOT_DOMAIN;
  const addressDomains = studentRootDomain && adminRootDomain
    ? { studentRootDomain, adminRootDomain }
    : null;
  // Pages légales : servies par le site (domaine racine des étudiants).
  const secure = process.env.NODE_ENV === "production";
  const conditionsUrl = buildLegalLinkUrl({ studentRootDomain, secure, path: LEGAL_LINK_PATHS.conditions });
  const privacyUrl = buildLegalLinkUrl({ studentRootDomain, secure, path: LEGAL_LINK_PATHS.privacy });

  return (
    <AuthShell title="Inscription de votre universit&eacute;" subtitle="Inscrivez votre établissement et publiez vos archives sur MyTablino." wide>
      <section className={authCardClass}>
        <ClearNoticeParams names={["google"]} />
        {unknownGoogleAccount ? (
          <p
            role="status"
            className="mb-4 rounded-[var(--radius-rounded)] border border-[color:var(--color-border)] px-3 py-2 text-sm text-[color:var(--color-text)]"
          >
            Aucun compte admin pour cette adresse Google. Créez le compte de votre université.
          </p>
        ) : null}
        {hostContext?.kind === "signup" ? <GoogleSignupButton /> : null}
        <SignupForm addressDomains={addressDomains} />
        {conditionsUrl && privacyUrl ? (
          <p className="mt-4 text-center text-xs text-[color:var(--color-muted-foreground)]">
            En cr&eacute;ant le compte de votre universit&eacute;, vous acceptez les{" "}
            <a href={conditionsUrl} className="font-semibold underline underline-offset-2">conditions d&rsquo;utilisation</a>{" "}
            et la{" "}
            <a href={privacyUrl} className="font-semibold underline underline-offset-2">politique de confidentialit&eacute;</a>.
          </p>
        ) : null}
        <p className="mt-3 text-center text-sm text-[color:var(--color-muted-foreground)]">
          D&eacute;j&agrave; un compte ?{" "}
          <Link href="/login" className={linkClass}>
            Se connecter
          </Link>
        </p>
      </section>
    </AuthShell>
  );
}
