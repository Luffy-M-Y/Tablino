"use client";

import { ShieldAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";
import {
  PayoutPhoneVerification,
  type PayoutPhoneVerificationActions,
} from "@/app/partenariat/payout-phone-verification";
import {
  getActivePayoutPhoneVerificationStatusAction,
  requestActivePayoutPhoneManualVerificationAction,
  startActivePayoutPhoneVerificationAction,
} from "@/app/payout-phone-actions";

/** Le serveur lit le numéro enregistré : le numéro passé par le composant est ignoré. */
const ACTIVE_UNIVERSITY_ACTIONS: PayoutPhoneVerificationActions = {
  start: () => startActivePayoutPhoneVerificationAction(),
  status: () => getActivePayoutPhoneVerificationStatusAction(),
  requestManual: () => requestActivePayoutPhoneManualVerificationAction(),
};

/** Délai avant l'actualisation : « Numéro vérifié » reste visible un instant. */
const REFRESH_DELAY_MS = 1500;

/**
 * Accueil d'une université active dont le numéro de versement n'est pas vérifié (accord du 05/12).
 * Numéro du partenariat affiché, non modifiable ; la carte disparaît une fois le numéro vérifié.
 */
export function PayoutPhoneVerifyCard({ phone }: { phone: string }) {
  const router = useRouter();
  const timerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
  }, []);

  const onVerified = useCallback(() => {
    if (timerRef.current !== null) return;
    timerRef.current = window.setTimeout(() => router.refresh(), REFRESH_DELAY_MS);
  }, [router]);

  return (
    <section
      aria-labelledby="payout-phone-verify-heading"
      className="mb-6 rounded-[var(--radius-rounded)] border border-amber-300 bg-amber-50 p-4 shadow-[var(--admin-card-shadow)]"
    >
      <h2 id="payout-phone-verify-heading" className="flex items-center gap-2 text-sm font-semibold text-amber-900">
        <span className="flex size-8 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
          <ShieldAlert size={16} aria-hidden="true" />
        </span>
        V&eacute;rifiez votre num&eacute;ro de versement
      </h2>
      <p className="mt-2 text-sm text-amber-900">
        Le si&egrave;ge vous verse votre part sur ce num&eacute;ro, une fois v&eacute;rifi&eacute;&nbsp;:{" "}
        <strong className="whitespace-nowrap tabular-nums">{phone}</strong>
      </p>
      <PayoutPhoneVerification
        phone={phone}
        normalizedPhone={phone}
        onVerified={onVerified}
        actions={ACTIVE_UNIVERSITY_ACTIONS}
      />
    </section>
  );
}
