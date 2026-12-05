export const instant = false;

import { redirect } from "next/navigation";
import { verifyGoogleSignupToken } from "@tablino/auth";
import { getUniversityPartnershipInfo } from "@tablino/db";
import { hasStudentSession } from "@/lib/authorization";
import { getCurrentUniversityId } from "@/lib/university";
import { BackButton } from "@/components/ui/BackButton";
import { AuthShell } from "@/components/ui/auth-shell";
import { authCardClass, mutedClass } from "@/components/ui/kit";
import { GoogleRegisterForm } from "./google-register-form";

export default async function GoogleInscriptionPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  if (await hasStudentSession()) redirect("/");

  // Université publique : inscription sans code d'accès. Visibilité inconnue : code exigé.
  const university = await getUniversityPartnershipInfo(await getCurrentUniversityId());
  const requiresAccessCode = university?.visibility !== "public";

  const params = await searchParams;
  const token = typeof params.token === "string" && params.token.length > 0
    ? params.token
    : "";
  let payload: ReturnType<typeof verifyGoogleSignupToken> = null;
  try {
    payload = token ? verifyGoogleSignupToken(token) : null;
  } catch {
    payload = null;
  }

  return (
    <AuthShell title="Inscription avec Google">
      <div className={authCardClass}>
        {payload === null ? (
          <>
            <p className={`text-sm ${mutedClass}`}>Lien expir&eacute;. Recommence avec Google.</p>
            <BackButton href="/connexion" className="mt-6">
              Retour &agrave; la connexion
            </BackButton>
          </>
        ) : (
          <>
            <p className={`mb-6 text-sm ${mutedClass}`}>{"Compte Google : " + payload.email}</p>
            <GoogleRegisterForm token={token} requiresAccessCode={requiresAccessCode} />
          </>
        )}
      </div>
    </AuthShell>
  );
}
