"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { errorClass, inputClass, labelClass, mutedClass, primaryButtonClass, secondaryButtonClass } from "@/components/ui/kit";
import { TurnstileField } from "@/components/auth/TurnstileField";
import { PendingLabel } from "@/components/ui/PendingLabel";
import { resendCodeAction, verifyCodeAction } from "./actions";

const RESEND_COOLDOWN_SECONDS = 60;
const RESEND_SUCCESS_MESSAGE = "Un nouveau code a été envoyé.";

export function VerificationForms() {
  const [verifyState, verifyAction, verifyPending] = useActionState(
    verifyCodeAction,
    { message: null },
  );
  const [resendState, resendAction, resendPending] = useActionState(
    resendCodeAction,
    { message: null },
  );
  const [secondsLeft, setSecondsLeft] = useState(RESEND_COOLDOWN_SECONDS);
  // Champ contrôlé : React 19 vide un champ libre après chaque envoi, même en erreur.
  const [code, setCode] = useState("");
  const codeInputRef = useRef<HTMLInputElement>(null);
  // Code refusé : il reste affiché, sélectionné ; une frappe le remplace, on peut aussi corriger un chiffre.
  useEffect(() => {
    if (verifyState.message !== null && !verifyState.redirectTo) codeInputRef.current?.select();
  }, [verifyState]);
  const [verifyTurnstileToken, setVerifyTurnstileToken] = useState("");
  const [resendTurnstileToken, setResendTurnstileToken] = useState("");
  useEffect(() => {
    if (verifyState.redirectTo) {
      window.location.assign(verifyState.redirectTo);
    }
  }, [verifyState.redirectTo]);
  useEffect(() => {
    if (resendState.redirectTo) {
      window.location.assign(resendState.redirectTo);
    }
  }, [resendState.redirectTo]);
  useEffect(function () {
    if (resendState.message === RESEND_SUCCESS_MESSAGE) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- mise à jour voulue après un résultat d'action ou un événement externe (comportement testé à l'écran)
      setResendTurnstileToken("");
      setSecondsLeft(RESEND_COOLDOWN_SECONDS);
    }
  }, [resendState]);
  useEffect(function () {
    if (secondsLeft <= 0) return;
    const timer = setTimeout(function () {
      setSecondsLeft(secondsLeft - 1);
    }, 1000);
    return function () {
      clearTimeout(timer);
    };
  }, [secondsLeft]);

  return (
    <div className="space-y-6">
      <form action={verifyAction} className="space-y-5">
        <div>
          <label htmlFor="code" className={labelClass}>
            Code de v&eacute;rification
          </label>
          <input
            id="code"
            name="code"
            ref={codeInputRef}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            required
            // Code centré et espacé ; le retrait compense l'espace ajouté après le dernier chiffre.
            className={`${inputClass} text-center text-xl font-semibold tracking-[0.5em] indent-[0.5em]`}
          />
        </div>
        <TurnstileField
          action="email_verify"
          onTokenChange={setVerifyTurnstileToken}
          resetKey={verifyState}
        />
        <button
          type="submit"
          aria-busy={verifyPending}
          disabled={verifyPending || !verifyTurnstileToken}
          className={primaryButtonClass}
        >
          <PendingLabel pending={verifyPending} pendingText="Vérification…">V&eacute;rifier</PendingLabel>
        </button>
        {verifyState.message !== null ? (
          <p className={errorClass} role="alert">{verifyState.message}</p>
        ) : null}
      </form>
      <form action={resendAction} className="space-y-3">
        {secondsLeft === 0 ? (
          <TurnstileField
            action="email_resend"
            onTokenChange={setResendTurnstileToken}
            resetKey={resendState}
          />
        ) : null}
        <button
          type="submit"
          aria-busy={resendPending}
          disabled={resendPending || secondsLeft > 0 || !resendTurnstileToken}
          className={secondaryButtonClass}
        >
          <PendingLabel pending={resendPending} pendingText="Envoi en cours…">
            {secondsLeft > 0 ? "Renvoyer le code (" + secondsLeft + " s)" : "Renvoyer le code"}
          </PendingLabel>
        </button>
        {resendState.message !== null ? (
          <p className={`text-sm ${mutedClass}`} role="status">{resendState.message}</p>
        ) : null}
      </form>
    </div>
  );
}
