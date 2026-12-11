"use client";

import { Check, LoaderCircle, MessageCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { secondaryButtonClass } from "@/components/auth-ui";
import {
  getPayoutPhoneVerificationStatusAction,
  requestPayoutPhoneManualVerificationAction,
  startPayoutPhoneVerificationAction,
  type PayoutPhoneManualRequestResult,
  type PayoutPhoneVerificationStart,
  type PayoutPhoneVerificationStatus,
} from "./actions";

/** Actions serveur de la vérification ; l'accueil d'une université active passe les siennes (accord du 05/12). */
export type PayoutPhoneVerificationActions = {
  start: (phone: string) => Promise<PayoutPhoneVerificationStart>;
  status: (phone: string) => Promise<PayoutPhoneVerificationStatus>;
  requestManual: (phone: string) => Promise<PayoutPhoneManualRequestResult>;
};

const PARTNERSHIP_ACTIONS: PayoutPhoneVerificationActions = {
  start: startPayoutPhoneVerificationAction,
  status: getPayoutPhoneVerificationStatusAction,
  requestManual: requestPayoutPhoneManualVerificationAction,
};

/** La page demande l'état toutes les 3 secondes pendant l'attente du message WhatsApp (accord du 03/12). */
const POLL_INTERVAL_MS = 3000;
/** Réponse du siège (secours sans WhatsApp, accord du 04/12) : contrôle toutes les 10 secondes. */
const MANUAL_POLL_INTERVAL_MS = 10000;

type Step =
  | { kind: "idle" }
  | { kind: "starting" }
  | { kind: "waiting"; link: string; code: string; expiresAt: number }
  | { kind: "expired" }
  | { kind: "verified" }
  | { kind: "requesting" }
  | { kind: "manual_pending" }
  | { kind: "manual_rejected" }
  | { kind: "error"; message: string };

/** Étape affichée d'après l'état lu sur le serveur, ou null si rien n'est en cours. */
function stepFromStatus(status: PayoutPhoneVerificationStatus): Step | null {
  if (status.verified) return { kind: "verified" };
  if (status.manual === "pending") return { kind: "manual_pending" };
  if (status.manual === "rejected") return { kind: "manual_rejected" };
  return null;
}

/**
 * Vérification du numéro Mobile Money par WhatsApp (accord du 03/12) : l'université envoie
 * « MYTABLINO <code> » au numéro MyTablino ; la page détecte seule la réception.
 * Montée avec key = numéro normalisé : un numéro changé repart de zéro.
 */
export function PayoutPhoneVerification({
  phone,
  normalizedPhone,
  onVerified,
  actions = PARTNERSHIP_ACTIONS,
}: {
  phone: string;
  normalizedPhone: string | null;
  onVerified: (normalizedPhone: string) => void;
  /** Constante de module, sinon le suivi repart à chaque rendu. */
  actions?: PayoutPhoneVerificationActions;
}) {
  const [step, setStep] = useState<Step>({ kind: "idle" });
  const busyRef = useRef(false);

  // Numéro déjà vérifié ou demande au siège en cours (page rechargée) : un seul contrôle.
  useEffect(() => {
    if (normalizedPhone === null) return;
    let active = true;
    const timer = window.setTimeout(() => {
      actions.status(phone).then(
        (status) => {
          const next = stepFromStatus(status);
          if (!active || next === null) return;
          setStep(next);
          if (next.kind === "verified") onVerified(normalizedPhone);
        },
        () => {},
      );
    }, 600);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
    // Montée par numéro (key) : le contrôle ne se refait pas à chaque rendu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Attente du message WhatsApp ou de la réponse du siège : vérification automatique, sans bouton.
  useEffect(() => {
    if ((step.kind !== "waiting" && step.kind !== "manual_pending") || normalizedPhone === null) return;
    let active = true;
    const interval = window.setInterval(() => {
      if (step.kind === "waiting" && Date.now() >= step.expiresAt) {
        window.clearInterval(interval);
        if (active) setStep({ kind: "expired" });
        return;
      }
      actions.status(phone).then(
        (status) => {
          if (!active) return;
          if (status.verified) {
            window.clearInterval(interval);
            setStep({ kind: "verified" });
            onVerified(normalizedPhone);
          } else if (step.kind === "manual_pending" && status.manual === "rejected") {
            window.clearInterval(interval);
            setStep({ kind: "manual_rejected" });
          }
        },
        () => {},
      );
    }, step.kind === "waiting" ? POLL_INTERVAL_MS : MANUAL_POLL_INTERVAL_MS);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [step, phone, normalizedPhone, onVerified, actions]);

  async function start() {
    if (busyRef.current || normalizedPhone === null) return;
    busyRef.current = true;
    // Onglet ouvert pendant le clic (sinon bloqué), détaché de la page (wa.me est externe).
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    setStep({ kind: "starting" });
    try {
      const result = await actions.start(phone);
      if (!result.ok) {
        tab?.close();
        setStep({ kind: "error", message: result.message });
        return;
      }
      if (tab && !tab.closed) tab.location.href = result.link;
      setStep({ kind: "waiting", link: result.link, code: result.code, expiresAt: Date.parse(result.expiresAt) });
    } catch {
      tab?.close();
      setStep({ kind: "error", message: "Vérification indisponible pour le moment. Réessayez plus tard." });
    } finally {
      busyRef.current = false;
    }
  }

  async function requestManual() {
    if (busyRef.current || normalizedPhone === null) return;
    busyRef.current = true;
    setStep({ kind: "requesting" });
    try {
      const result = await actions.requestManual(phone);
      setStep(result.ok ? { kind: "manual_pending" } : { kind: "error", message: result.message });
    } catch {
      setStep({ kind: "error", message: "Demande impossible pour le moment. Réessayez plus tard." });
    } finally {
      busyRef.current = false;
    }
  }

  const manualLink = (
    <button
      type="button"
      onClick={() => {
        void requestManual();
      }}
      disabled={normalizedPhone === null}
      className="text-sm font-medium text-[color:var(--color-primary)] underline underline-offset-2 hover:no-underline disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-ring)]"
    >
      Ce num&eacute;ro n&rsquo;a pas WhatsApp ?
    </button>
  );

  return (
    <section
      aria-labelledby="payout-phone-verification-title"
      className="mt-3 rounded-[var(--radius-rounded)] border border-[color:var(--color-border)] bg-[color:var(--color-page-background)] p-4"
    >
      <h3 id="payout-phone-verification-title" className="text-sm font-semibold text-[color:var(--color-foreground)]">
        V&eacute;rifiez votre num&eacute;ro
      </h3>

      {step.kind === "verified" ? (
        <p role="status" className="mt-2 flex items-center gap-2 text-sm font-medium text-green-700">
          <span aria-hidden="true" className="flex size-6 items-center justify-center rounded-full bg-green-600 text-white">
            <Check size={15} strokeWidth={3} />
          </span>
          Num&eacute;ro v&eacute;rifi&eacute;.
        </p>
      ) : step.kind === "waiting" ? (
        <div className="mt-2 space-y-3 text-sm text-[color:var(--color-foreground)]">
          <p>
            Envoyez le message <strong className="font-mono">MYTABLINO {step.code}</strong> sur WhatsApp, depuis ce
            num&eacute;ro. Le code est valable 10 minutes.
          </p>
          <a href={step.link} target="_blank" rel="noopener noreferrer" className={`${secondaryButtonClass} inline-flex items-center justify-center gap-2`}>
            <MessageCircle size={18} aria-hidden="true" />
            Ouvrir WhatsApp
          </a>
          <p role="status" className="flex items-center gap-2 text-[color:var(--color-muted-foreground)]">
            <LoaderCircle size={16} aria-hidden="true" className="motion-safe:animate-spin" />
            En attente de votre message&hellip;
          </p>
          {manualLink}
        </div>
      ) : step.kind === "requesting" ? (
        <p role="status" className="mt-2 flex items-center gap-2 text-sm text-[color:var(--color-muted-foreground)]">
          <LoaderCircle size={16} aria-hidden="true" className="motion-safe:animate-spin" />
          Envoi de la demande au si&egrave;ge&hellip;
        </p>
      ) : step.kind === "manual_pending" ? (
        <div className="mt-2 space-y-2 text-sm text-[color:var(--color-foreground)]">
          <p>
            Demande envoy&eacute;e au si&egrave;ge. Il va faire un petit d&eacute;p&ocirc;t test sur ce num&eacute;ro.
            Cette page se mettra &agrave; jour seule, et vous recevrez un e-mail.
          </p>
          <p role="status" className="flex items-center gap-2 text-[color:var(--color-muted-foreground)]">
            <LoaderCircle size={16} aria-hidden="true" className="motion-safe:animate-spin" />
            En attente du si&egrave;ge&hellip;
          </p>
        </div>
      ) : (
        <div className="mt-2 space-y-3 text-sm">
          <p className="text-[color:var(--color-muted-foreground)]">
            Envoyez un code par WhatsApp depuis ce num&eacute;ro pour prouver qu&rsquo;il est bien le v&ocirc;tre.
            Ce num&eacute;ro doit avoir WhatsApp pour la v&eacute;rification automatique.
          </p>
          {step.kind === "expired" ? (
            <p role="alert" className="font-medium text-[color:var(--color-destructive-text)]">Code expir&eacute;. Recommencez.</p>
          ) : null}
          {step.kind === "manual_rejected" ? (
            <p role="alert" className="font-medium text-[color:var(--color-destructive-text)]">
              Num&eacute;ro non v&eacute;rifi&eacute; par le si&egrave;ge. V&eacute;rifiez le num&eacute;ro saisi.
            </p>
          ) : null}
          {step.kind === "error" ? (
            <p role="alert" className="font-medium text-[color:var(--color-destructive-text)]">{step.message}</p>
          ) : null}
          <button
            type="button"
            onClick={() => {
              void start();
            }}
            disabled={normalizedPhone === null || step.kind === "starting"}
            aria-busy={step.kind === "starting"}
            className={`${secondaryButtonClass} inline-flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-60`}
          >
            {step.kind === "starting" ? (
              <LoaderCircle size={18} aria-hidden="true" className="motion-safe:animate-spin" />
            ) : (
              <MessageCircle size={18} aria-hidden="true" />
            )}
            V&eacute;rifier par WhatsApp
          </button>
          {normalizedPhone === null ? (
            <p className="text-xs text-[color:var(--color-muted-foreground)]">Saisissez d&rsquo;abord les 8 chiffres du num&eacute;ro.</p>
          ) : null}
          <div>{manualLink}</div>
        </div>
      )}
    </section>
  );
}
