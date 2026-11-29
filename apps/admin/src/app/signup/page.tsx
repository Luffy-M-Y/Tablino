import Link from "next/link";
import { AuthShell, authCardClass, linkClass } from "@/components/auth-ui";
import { getAdminHostContext } from "@/lib/admin-host-context";
import { ADMIN_UNKNOWN_GOOGLE_ACCOUNT_PARAM } from "@/lib/admin-return-url.mjs";
import { GoogleSignupButton } from "./google-signup-button";
import { SignupForm } from "./signup-form";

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

  return (
    <AuthShell title="Inscription de votre universit&eacute;" wide>
      <section className={authCardClass}>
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
