import "server-only";

import { sendPayoutPhoneManualRequestAlertEmail, sendPayoutPhoneVerifiedEmail } from "@tablino/email";
import { resolveApprovalsUrl } from "./approval-alert-url.mjs";
import { sendWithRetry } from "./send-with-retry.mjs";

// Secours sans WhatsApp (accord du 04/12). Un échec d'envoi ne bloque jamais l'action.

function describeFailure(error: unknown): string {
  const failure = error as { name?: unknown; status?: unknown; cause?: { code?: unknown } } | null | undefined;
  return `${String(failure?.name ?? "Error")}, ${String(failure?.status ?? failure?.cause?.code ?? "inconnu")}`;
}

/** Alerte e-mail au siège : nouvelle demande de vérification manuelle. */
export async function notifySuperAdminOfPayoutPhoneRequest(university: { name: string; acronym: string | null }): Promise<void> {
  const alertEmail = process.env.SUPER_ADMIN_ALERT_EMAIL?.trim();
  if (!alertEmail) {
    console.warn("[alerte-numero] variable absente");
    return;
  }
  const approvalsUrl = resolveApprovalsUrl({
    rootDomain: process.env.ADMIN_ROOT_DOMAIN,
    secure: process.env.NODE_ENV === "production",
  });
  try {
    await sendWithRetry(() => sendPayoutPhoneManualRequestAlertEmail(alertEmail, university, approvalsUrl));
    console.log("[alerte-numero] alerte envoyee");
  } catch (error) {
    console.error(`[alerte-numero] echec apres essais (${describeFailure(error)})`);
  }
}

/** E-mail à l'admin de l'université : numéro vérifié par le siège. Renvoie true si envoyé. */
export async function notifyUniversityOfVerifiedPayoutPhone(to: string, universityName: string): Promise<boolean> {
  try {
    await sendWithRetry(() => sendPayoutPhoneVerifiedEmail(to, universityName));
    return true;
  } catch (error) {
    console.error(`[numero-verifie] echec apres essais (${describeFailure(error)})`);
    return false;
  }
}
