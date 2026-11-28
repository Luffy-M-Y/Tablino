export const instant = false;

import type { CSSProperties } from "react";
import { Check } from "lucide-react";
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

// Fonctionnalités de l'offre Pro (chacune correspond à une page existante du site étudiant).
const PRO_FEATURES = [
  "Tous les cours de votre université",
  "Tous les devoirs de votre université",
  "Recherche dans les cours et les devoirs",
  "Téléchargement des fichiers",
  "Paiement unique, sans renouvellement automatique",
];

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
  // Même règle que startTrial (already_subscribed) : après un premier paiement Pro, l'essai disparaît.
  const showTrial = user.currentPlan === null;

  if (decision === "revoked" || status.kind === "revoked") forbidden();

  let statusTitle = "Aucun accès actif";
  let statusDetail = "Choisissez une offre pour accéder à vos cours et devoirs.";
  if (status.kind === "trial") {
    const unit = status.daysLeft > 1 ? "jours restants" : "jour restant";
    statusTitle = "Essai gratuit";
    statusDetail = `Se termine le ${formatAccessDate(status.endsAt)} (${status.daysLeft} ${unit}).`;
  } else if (status.kind === "expired") {
    statusDetail = `Votre accès a pris fin le ${formatAccessDate(status.endedAt)}. Choisissez une offre pour continuer.`;
  }

  return (
    <PageContainer>
      <BackButton href="/" className="mb-6">
        Retour à l&rsquo;accueil
      </BackButton>
      <h1 className="mb-6 text-center text-2xl font-bold text-[color:var(--color-text)] sm:text-3xl">Mon acc&egrave;s</h1>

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

      {/* Pro : le statut est déjà dans la carte Pro (« Offre active jusqu'au … »). */}
      {status.kind !== "pro" ? (
      <section
        aria-labelledby="access-status-title"
        className="mb-6 rounded-[var(--radius-rounded)] border border-[color:var(--color-border)] bg-white p-5"
      >
        <h2 id="access-status-title" className={`text-sm font-semibold ${mutedClass}`}>Statut actuel</h2>
        <p className="mt-1 text-xl font-bold text-[color:var(--color-text)]">{statusTitle}</p>
        <p className={`mt-1 text-sm ${mutedClass}`}>{statusDetail}</p>
      </section>
      ) : null}

      <div className={showTrial ? "grid grid-cols-1 gap-6 md:grid-cols-2" : "mx-auto w-full max-w-md"}>
        {showTrial ? (
        <section
          style={{ "--tbl-i": 0 } as CSSProperties}
          className={`${cardClass} tbl-reveal`}
        >
          <h2 className="mb-2 text-2xl font-bold text-[color:var(--color-text)]">Essai gratuit</h2>
          {status.kind === "trial" ? (
            <div role="status" className={`rounded-[var(--radius-rounded)] border border-[color:var(--color-border)] bg-[color:var(--color-page-background)] px-4 py-3 text-sm ${mutedClass}`}>
              Essai en cours jusqu&rsquo;au {formatAccessDate(status.endsAt)}.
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
        ) : null}

        <section
          aria-labelledby="pro-offer-title"
          style={{ "--tbl-i": 1 } as CSSProperties}
          className={`${cardClass} tbl-reveal p-6 sm:p-8`}
        >
          <div className="text-center">
            <h2 id="pro-offer-title" className="text-2xl font-bold text-[color:var(--color-text)]">Pro</h2>
            <p className="mt-2">
              <span className="text-4xl font-bold text-[color:var(--color-text)]">{PRO_PRICE_LABEL}</span>
            </p>
            <p className={`mt-1 text-sm ${mutedClass}`}>{PRO_DURATION_LABEL}</p>
          </div>
          <div className="mt-5">
            {status.kind === "pro" ? (
              <div role="status" className={`rounded-[var(--radius-rounded)] border border-[color:var(--color-border)] bg-[color:var(--color-page-background)] px-4 py-3 text-center text-sm ${mutedClass}`}>
                Offre active jusqu&rsquo;au {formatAccessDate(status.endsAt)}.
              </div>
            ) : (
              <form method="post" action="/paiement/pro">
                <button type="submit" className={primaryButtonClass}>
                  Passer &agrave; Pro
                </button>
              </form>
            )}
          </div>
          <ul className="mt-5 space-y-3 border-t border-[color:var(--color-border)] pt-5" aria-label="Inclus dans Pro">
            {PRO_FEATURES.map((feature) => (
              <li key={feature} className="flex items-start gap-3 text-sm text-[color:var(--color-text)]">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[color:var(--color-primary)] text-white">
                  <Check size={14} strokeWidth={3} aria-hidden="true" />
                </span>
                {feature}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </PageContainer>
  );
}
