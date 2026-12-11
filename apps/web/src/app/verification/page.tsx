export const instant = false;

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  getEmailVerificationCookieConfig,
  verifyEmailVerificationToken,
} from "@tablino/auth";
import { hasStudentSession } from "@/lib/authorization";
import { BackButton } from "@/components/ui/BackButton";
import { AuthShell } from "@/components/ui/auth-shell";
import { authCardClass, mutedClass } from "@/components/ui/kit";
import { VerificationForms } from "./verification-forms";

export default async function VerificationPage() {
  if (await hasStudentSession()) redirect("/");

  const cookieStore = await cookies();
  const raw = cookieStore.get(getEmailVerificationCookieConfig().name)?.value ?? "";
  let userId: string | null = null;
  try {
    userId = raw ? verifyEmailVerificationToken(raw) : null;
  } catch {
    userId = null;
  }

  return (
    <AuthShell title="V&eacute;rification de l'email">
      <div className={authCardClass}>
        {userId === null ? (
          <>
            <p className={`text-sm ${mutedClass}`}>
              Lien expir&eacute;. Recommence ton inscription ou connecte-toi.
            </p>
            <BackButton href="/connexion" className="mt-6">
              Retour &agrave; la connexion
            </BackButton>
          </>
        ) : (
          <>
            <p className={`mb-6 text-sm ${mutedClass}`}>
              Un code &agrave; 6 chiffres a &eacute;t&eacute; envoy&eacute; &agrave; ton adresse e-mail. Il est valable 10 minutes.
            </p>
            <VerificationForms />
          </>
        )}
      </div>
    </AuthShell>
  );
}
