export const instant = false;

import type { CSSProperties, ReactNode } from "react";
import { Check, Gift, Sparkles, type LucideIcon } from "lucide-react";
import { PLAN_CONFIG, decideStudentAccess } from "@tablino/db";
import { forbidden } from "next/navigation";
import { describeAccessStatus, formatAccessDate } from "@/lib/access-status.mjs";
import { requireStudentSession } from "@/lib/authorization";
import { BackButton } from "@/components/ui/BackButton";
import { cardClass, errorClass, linkClass, mutedClass, primaryButtonClass } from "@/components/ui/kit";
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
  limite: { tone: "error", text: "Trop de paiements lancés. Réessayez dans une heure." },
  erreur: { tone: "error", text: "Paiement non validé. Si vous avez été débité, contactez le support." },
} as const;

type PaymentMessageKey = keyof typeof PAYMENT_MESSAGES;

// Inclus dans l'essai : mêmes droits que Pro, une seule fois.
const TRIAL_FEATURES = [
  "Mêmes droits que Pro pendant 30 jours",
  "Téléchargement compris",
  "Une seule fois par étudiant",
];

const statusBoxClass = `rounded-[var(--radius-rounded)] border border-[color:var(--color-border)] bg-[color:var(--color-page-background)] px-4 py-3 text-center text-sm ${mutedClass}`;

// Carte d'offre : verticale, étroite, de même hauteur que sa voisine.
function OfferCard({
  icon: Icon,
  title,
  subtitle,
  price,
  priceNote,
  features,
  featuresLabel,
  index,
  labelledBy,
  children,
}: {
  icon: LucideIcon;
  title: string;
  subtitle: string;
  price: string;
  priceNote: string;
  features: string[];
  featuresLabel: string;
  index: number;
  labelledBy: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={labelledBy}
      style={{ "--tbl-i": index } as CSSProperties}
      className={`${cardClass} tbl-reveal flex w-full max-w-xs flex-col p-5`}
    >
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-rounded)] bg-[color:var(--color-brand)] text-white">
          <Icon size={18} aria-hidden="true" />
        </span>
        <div>
          <h2 id={labelledBy} className="text-lg font-bold leading-tight text-[color:var(--color-text)]">{title}</h2>
          <p className={`text-xs ${mutedClass}`}>{subtitle}</p>
        </div>
      </div>
      <p className="mt-4 flex items-baseline gap-2">
        <span className="text-2xl font-bold text-[color:var(--color-text)]">{price}</span>
        <span className={`text-sm ${mutedClass}`}>{priceNote}</span>
      </p>
      <div className="mt-4">{children}</div>
      <ul className="mt-4 space-y-2 border-t border-[color:var(--color-border)] pt-4" aria-label={featuresLabel}>
        {features.map((feature) => (
          <li key={feature} className="flex items-start gap-2 text-sm text-[color:var(--color-text)]">
            <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[color:var(--color-primary)] text-white">
              <Check size={11} strokeWidth={3} aria-hidden="true" />
            </span>
            {feature}
          </li>
        ))}
      </ul>
    </section>
  );
}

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
    <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
      {/* Page tenue sur un écran : titre sur la ligne du bouton Retour, espaces réduits. */}
      <div className="relative mb-4 flex min-h-11 items-center justify-center">
        <BackButton href="/" className="absolute left-0" compactOnMobile>
          Retour à l&rsquo;accueil
        </BackButton>
        <h1 className="text-2xl font-bold text-[color:var(--color-text)]">Mon acc&egrave;s</h1>
      </div>

      {paymentMessage !== null ? (
        <div
          role={paymentMessage.tone === "error" ? "alert" : "status"}
          className={paymentMessage.tone === "error"
            ? `mx-auto mb-4 max-w-xl ${errorClass}`
            : "mx-auto mb-4 max-w-xl rounded-[var(--radius-rounded)] border border-[color:var(--color-border)] bg-white px-4 py-3 text-sm text-[color:var(--color-text)]"}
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
      <section aria-labelledby="access-status-title" className="mx-auto mb-5 max-w-xl text-center">
        <h2 id="access-status-title" className="text-base font-bold text-[color:var(--color-text)]">
          <span className={`font-semibold ${mutedClass}`}>Statut actuel : </span>{statusTitle}
        </h2>
        <p className={`text-sm ${mutedClass}`}>{statusDetail}</p>
      </section>
      ) : null}

      <div className="flex flex-wrap items-stretch justify-center gap-6">
        {showTrial ? (
        <OfferCard
          icon={Gift}
          title="Essai gratuit"
          subtitle="Découvrez MyTablino"
          price="0 FCFA"
          priceNote="pendant 30 jours"
          features={TRIAL_FEATURES}
          featuresLabel="Inclus dans l’essai"
          index={0}
          labelledBy="trial-offer-title"
        >
          {status.kind === "trial" ? (
            <div role="status" className={statusBoxClass}>
              Essai en cours jusqu&rsquo;au {formatAccessDate(status.endsAt)}.
            </div>
          ) : !trialUsed ? (
            <TrialForm />
          ) : (
            <div role="status" className={statusBoxClass}>
              Vous avez d&eacute;j&agrave; utilis&eacute; l&rsquo;essai gratuit. Passez &agrave; Pro.
            </div>
          )}
        </OfferCard>
        ) : null}

        <OfferCard
          icon={Sparkles}
          title="Pro"
          subtitle="Tous vos cours et devoirs"
          price={PRO_PRICE_LABEL}
          priceNote={PRO_DURATION_LABEL}
          features={PRO_FEATURES}
          featuresLabel="Inclus dans Pro"
          index={1}
          labelledBy="pro-offer-title"
        >
          {status.kind === "pro" ? (
            <div className="space-y-3">
              <div role="status" className={statusBoxClass}>
                Offre active jusqu&rsquo;au {formatAccessDate(status.endsAt)}.
              </div>
              {/* Paiement en avance : la nouvelle période commence à la fin de l'actuelle. */}
              <form method="post" action="/paiement/pro">
                <button type="submit" className={primaryButtonClass}>
                  Prolonger de 30 jours
                </button>
              </form>
              <p className={`text-center text-xs ${mutedClass}`}>
                Les 30 jours s&rsquo;ajoutent apr&egrave;s le {formatAccessDate(status.endsAt)}.
              </p>
            </div>
          ) : (
            <form method="post" action="/paiement/pro">
              <button type="submit" className={primaryButtonClass}>
                Passer &agrave; Pro
              </button>
            </form>
          )}
        </OfferCard>
      </div>
    </div>
  );
}
