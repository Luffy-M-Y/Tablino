export const instant = false;

import type { CSSProperties } from "react";
import { PLAN_CONFIG, decideStudentAccess } from "@tablino/db";
import { forbidden } from "next/navigation";
import { describeAccessStatus, formatAccessDate } from "@/lib/access-status.mjs";
import { requireStudentSession } from "@/lib/authorization";
import { BackButton } from "@/components/ui/BackButton";
import { PageContainer, cardClass, errorClass, linkClass, mutedClass, primaryButtonClass } from "@/components/ui/kit";
import { ClearPaymentParam } from "./clear-payment-param";
import { TrialForm } from "./trial-form";

const PRO_PRICE_LABEL = `${new Intl.NumberFormat("fr-FR").format(PLAN_CONFIG.premium_pro.priceXof)} FCFA`;
const PRO_DURATION_LABEL = `pour ${PLAN_CONFIG.premium_pro.durationDays} jours`;

// Retour de /paiement/retour (?paiement=...) : message affiché, aucune décision prise ici.
const PAYMENT_MESSAGES = {
  ok: { tone: "success", text: "Paiement confirmé. Votre offre Pro est active." },
  attente: { tone: "pending", text: "Paiement en attente de confirmation." },
  echec: { tone: "error", text: "Le paiement a échoué ou a été annulé." },
  introuvable: { tone: "error", text: "Aucun paiement en cours. Relancez le paiement." },
  indisponible: { tone: "error", text: "Paiement indisponible pour le moment. Réessayez plus tard." },
  erreur: { tone: "error", text: "Paiement non validé. Si vous avez été débité, contactez le support." },
} as const;

type PaymentMessageKey = keyof typeof PAYMENT_MESSAGES;

function isPaymentMessageKey(value: unknown): value is PaymentMessageKey {
  return typeof value === "string" && Object.hasOwn(PAYMENT_MESSAGES, value);
}

export default async function ChoisirAccesPage({
  searchParams,
}: {
  searchParams: Promise<{ paiement?: string | string[] }>;
}) {
  const user = await requireStudentSession();
  const { paiement } = await searchParams;
  const paymentKey = isPaymentMessageKey(paiement) ? paiement : null;
  const paymentMessage = paymentKey === null ? null : PAYMENT_MESSAGES[paymentKey];
  const now = new Date();
  const decision = decideStudentAccess(user, now);
  const status = describeAccessStatus(user, now);
  const trialUsed = user.trialEndsAt !== null;

  if (decision === "revoked" || status.kind === "revoked") forbidden();

  let statusTitle = "Aucun accès actif";
  let statusDetail = "Choisissez une offre pour accéder à vos cours et devoirs.";
  if (status.kind === "trial") {
    const unit = status.daysLeft > 1 ? "jours restants" : "jour restant";
    statusTitle = "Essai gratuit";
    statusDetail = `Se termine le ${formatAccessDate(status.endsAt)} (${status.daysLeft} ${unit}).`;
  } else if (status.kind === "pro") {
    statusTitle = "Pro";
    statusDetail = `Actif jusqu’au ${formatAccessDate(status.endsAt)}.`;
  } else if (status.kind === "expired") {
    statusDetail = `Votre accès a pris fin le ${formatAccessDate(status.endedAt)}. Choisissez une offre pour continuer.`;
  }

  return (
    <PageContainer>
      <BackButton href="/" className="mb-6">
        Retour à l&rsquo;accueil
      </BackButton>
      <h1 className="mb-8 text-2xl font-bold text-[color:var(--color-text)] sm:text-3xl">Mon acc&egrave;s</h1>

      {paymentMessage !== null ? (
        <div
          role={paymentMessage.tone === "error" ? "alert" : "status"}
          className={paymentMessage.tone === "error"
            ? `mb-8 ${errorClass}`
            : "mb-8 rounded-[var(--radius-rounded)] border border-[color:var(--color-border)] bg-white px-4 py-3 text-sm text-[color:var(--color-text)]"}
        >
          {paymentMessage.text}
          {paymentMessage.tone === "pending" ? (
            <>
              {" "}
              <a href="/paiement/retour" className={linkClass}>V&eacute;rifier de nouveau</a>
            </>
          ) : null}
          <ClearPaymentParam />
        </div>
      ) : null}

      <section
        aria-labelledby="access-status-title"
        className="mb-8 rounded-[var(--radius-rounded)] border border-[color:var(--color-border)] bg-white p-5"
      >
        <h2 id="access-status-title" className={`text-sm font-semibold ${mutedClass}`}>Statut actuel</h2>
        <p className="mt-1 text-xl font-bold text-[color:var(--color-text)]">{statusTitle}</p>
        <p className={`mt-1 text-sm ${mutedClass}`}>{statusDetail}</p>
      </section>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <section
          style={{ "--tbl-i": 0 } as CSSProperties}
          className={`${cardClass} tbl-reveal`}
        >
          <h2 className="mb-2 text-2xl font-bold text-[color:var(--color-text)]">Essai gratuit</h2>
          {status.kind === "trial" ? (
            <div role="status" className={`rounded-[var(--radius-rounded)] border border-[color:var(--color-border)] bg-[color:var(--color-page-background)] px-4 py-3 text-sm ${mutedClass}`}>
              Essai en cours jusqu&rsquo;au {formatAccessDate(status.endsAt)}.
            </div>
          ) : status.kind === "pro" ? (
            <div role="status" className={`rounded-[var(--radius-rounded)] border border-[color:var(--color-border)] bg-[color:var(--color-page-background)] px-4 py-3 text-sm ${mutedClass}`}>
              Vous avez d&eacute;j&agrave; l&rsquo;offre Pro.
            </div>
          ) : !trialUsed ? (
            <>
              <p className={`mb-6 text-sm ${mutedClass}`}>
                Profitez d&rsquo;un mois d&rsquo;essai avec les m&ecirc;mes droits que Pro, t&eacute;l&eacute;chargement compris, une seule fois.
              </p>
              <TrialForm />
            </>
          ) : (
            <div role="status" className={`rounded-[var(--radius-rounded)] border border-[color:var(--color-border)] bg-[color:var(--color-page-background)] px-4 py-3 text-sm ${mutedClass}`}>
              Vous avez d&eacute;j&agrave; utilis&eacute; l&rsquo;essai gratuit. Passez &agrave; Pro.
            </div>
          )}
        </section>

        <section
          style={{ "--tbl-i": 1 } as CSSProperties}
          className={`${cardClass} tbl-reveal`}
        >
          <h2 className="mb-2 text-2xl font-bold text-[color:var(--color-text)]">Pro</h2>
          <p className="mb-3">
            <span className="text-3xl font-bold text-[color:var(--color-text)]">{PRO_PRICE_LABEL}</span>{" "}
            <span className={`text-sm ${mutedClass}`}>{PRO_DURATION_LABEL}</span>
          </p>
          <p className={`mb-6 text-sm ${mutedClass}`}>
            Acc&eacute;dez &agrave; vos cours et devoirs, t&eacute;l&eacute;chargement compris.
          </p>
          {status.kind === "pro" ? (
            <div role="status" className={`rounded-[var(--radius-rounded)] border border-[color:var(--color-border)] bg-[color:var(--color-page-background)] px-4 py-3 text-sm ${mutedClass}`}>
              Offre active jusqu&rsquo;au {formatAccessDate(status.endsAt)}.
            </div>
          ) : (
            <form method="post" action="/paiement/pro">
              <button type="submit" className={primaryButtonClass}>
                Passer &agrave; Pro
              </button>
            </form>
          )}
        </section>
      </div>
    </PageContainer>
  );
}
