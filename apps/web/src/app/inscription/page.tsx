export const instant = false;

import Link from "next/link";
import { redirect } from "next/navigation";
import { getUniversityPartnershipInfo } from "@tablino/db";
import { hasStudentSession } from "@/lib/authorization";
import { getCurrentUniversityId } from "@/lib/university";
import { BackButton } from "@/components/ui/BackButton";
import { AuthShell } from "@/components/ui/auth-shell";
import { authCardClass, linkClass, mutedClass } from "@/components/ui/kit";
import { buildLegalPageUrl } from "@/lib/site-legal.mjs";
import { GoogleSignInButton } from "../connexion/google-sign-in-button";
import { RegisterForm } from "./register-form";

export default async function InscriptionPage() {
  if (await hasStudentSession()) redirect("/");

  // Université publique : inscription sans code d'accès. Visibilité inconnue : code exigé.
  const university = await getUniversityPartnershipInfo(await getCurrentUniversityId());
  const requiresAccessCode = university?.visibility !== "public";
  // Pages légales : sur le domaine racine, lien absolu depuis l'hôte de l'université.
  const secure = process.env.NODE_ENV === "production";
  const conditionsUrl = buildLegalPageUrl({ rootDomain: process.env.ROOT_DOMAIN, secure, path: "/conditions" });
  const privacyUrl = buildLegalPageUrl({ rootDomain: process.env.ROOT_DOMAIN, secure, path: "/confidentialite" });

  return (
    <AuthShell title={<>Inscription &eacute;tudiante</>}>
      <BackButton href="/" className="mb-3">
        Retour à l&rsquo;accueil
      </BackButton>
      <div className={authCardClass}>
        {/* Même départ que /connexion : un compte Google nouveau finit sur /inscription/google. */}
        <GoogleSignInButton />
        <div className="my-4 flex items-center gap-3">
          <span className="h-px flex-1 bg-[color:var(--color-border)]" />
          <span className={`text-sm ${mutedClass}`}>ou</span>
          <span className="h-px flex-1 bg-[color:var(--color-border)]" />
        </div>
        <RegisterForm requiresAccessCode={requiresAccessCode} />
        {conditionsUrl && privacyUrl && (
          <p className={`mt-4 text-center text-xs ${mutedClass}`}>
            En cr&eacute;ant un compte, vous acceptez les{" "}
            <a href={conditionsUrl} className="font-semibold text-[color:var(--color-primary-text)] underline underline-offset-2">conditions d&rsquo;utilisation</a>{" "}
            et la{" "}
            <a href={privacyUrl} className="font-semibold text-[color:var(--color-primary-text)] underline underline-offset-2">politique de confidentialit&eacute;</a>.
          </p>
        )}
        <p className={`mt-6 text-center text-sm ${mutedClass}`}>
          D&eacute;j&agrave; inscrit ?{" "}
          <Link href="/connexion" className={linkClass}>
            Se connecter
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
