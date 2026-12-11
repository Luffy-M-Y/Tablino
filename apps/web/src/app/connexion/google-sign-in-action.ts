"use server";

import { createOauthStartTicket } from "@tablino/db";
import { cookies } from "next/headers";
import { runStartGoogleSignIn } from "@/lib/google-sign-in-start.mjs";
import {
  createOauthReturnBinding,
  getOauthReturnBindingCookieOptions,
  OAUTH_RETURN_BINDING_COOKIE_NAME,
} from "@/lib/oauth-return-binding.mjs";
import { getCurrentUniversityId } from "@/lib/university";

export type { StartGoogleSignInResult } from "@/lib/google-sign-in-start.mjs";

/** Server Action publique : zéro argument, zéro entrée client. */
export async function startGoogleSignInAction() {
  const result = await runStartGoogleSignIn({
    getUniversityId: getCurrentUniversityId,
    createTicket: (universityId) => createOauthStartTicket(universityId, "web"),
    getCentralHost: () => process.env.AUTH_CENTRAL_HOST,
    secure: process.env.NODE_ENV === "production",
  });
  if (!result.ok) return result;

  // Liaison au navigateur : le retour Google n'est accepté que par ce navigateur.
  const binding = createOauthReturnBinding(result.ticket, process.env.NEXTAUTH_SECRET);
  if (binding === null) {
    return { ok: false as const, message: "Impossible de démarrer la connexion. Réessayez." };
  }
  (await cookies()).set(
    OAUTH_RETURN_BINDING_COOKIE_NAME,
    binding,
    getOauthReturnBindingCookieOptions(process.env.NODE_ENV === "production"),
  );
  return result;
}
