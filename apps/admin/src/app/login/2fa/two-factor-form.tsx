"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { errorClass, inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from "@/components/auth-ui";
import { PendingLabel } from "@/components/pending-label";
import { RecoveryCodesPanel } from "@/components/recovery-codes-panel";
import { startLogin2faEnrollmentAction, verifyLogin2faAction, type Login2faState } from "./actions";

export type TwoFactorView =
  | { kind: "code" }
  | { kind: "enroll-start" }
  | { kind: "enroll"; qrSize: number; qrPath: string; secret: string };

const initialState: Login2faState = { message: null };

export function TwoFactorForm({ view }: { view: TwoFactorView | null }) {
  const [startState, startAction, starting] = useActionState(startLogin2faEnrollmentAction, initialState);
  const [verifyState, verifyAction, verifying] = useActionState(verifyLogin2faAction, initialState);
  const [code, setCode] = useState("");
  const [recoveryInput, setRecoveryInput] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const codeInputRef = useRef<HTMLInputElement>(null);
  // Code refusé : il reste affiché, sélectionné ; une frappe le remplace (comme /verify).
  useEffect(() => {
    if (verifyState.message !== null) codeInputRef.current?.select();
  }, [verifyState]);
  const busy = starting || verifying;

  // Activation terminée, session ouverte : les codes de secours s'affichent avant l'accueil.
  if (verifyState.recoveryCodes) {
    return (
      <RecoveryCodesPanel codes={verifyState.recoveryCodes} buttonClassName={secondaryButtonClass}>
        <button
          type="button"
          aria-busy={leaving}
          disabled={leaving}
          onClick={() => {
            setLeaving(true);
            window.location.assign("/");
          }}
          className={primaryButtonClass}
        >
          <PendingLabel pending={leaving} pendingText="Ouverture de l’accueil…">
            J&apos;ai conserv&eacute; mes codes, continuer
          </PendingLabel>
        </button>
      </RecoveryCodesPanel>
    );
  }

  if (view === null) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-[color:var(--color-muted-foreground)]">
          &Eacute;tape expir&eacute;e (5 minutes). Reconnectez-vous.
        </p>
        <Link href="/login" className={secondaryButtonClass}>
          Retour &agrave; la connexion
        </Link>
      </div>
    );
  }

  const recoveryMode = view.kind === "code" && recoveryInput;
  const codeReady = recoveryMode ? code.replace(/-/g, "").length === 16 : code.length === 6;

  if (view.kind === "enroll-start") {
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const formData = new FormData(event.currentTarget);
          startTransition(() => startAction(formData));
        }}
        className="space-y-4"
      >
        <p className="text-sm text-[color:var(--color-muted-foreground)]">
          La double authentification est obligatoire pour les comptes d&apos;administration. Installez une application
          d&apos;authentification sur votre t&eacute;l&eacute;phone (Google Authenticator, Microsoft Authenticator,
          Aegis&hellip;), puis activez-la.
        </p>
        <button type="submit" disabled={busy} className={primaryButtonClass}>
          {starting ? "Préparation…" : "Activer la double authentification"}
        </button>
        {startState.message ? <p role="alert" className={errorClass}>{startState.message}</p> : null}
      </form>
    );
  }

  return (
    <div className="space-y-5">
      {view.kind === "enroll" ? (
        <div className="space-y-3">
          <p className="text-sm text-[color:var(--color-muted-foreground)]">
            Scannez ce QR code avec votre application d&apos;authentification, puis saisissez le code affich&eacute;.
          </p>
          <svg
            role="img"
            aria-label="QR code de la double authentification"
            viewBox={`0 0 ${view.qrSize} ${view.qrSize}`}
            shapeRendering="crispEdges"
            className="mx-auto h-56 w-56 rounded-[var(--radius-rounded)] border border-[color:var(--color-border)] bg-white"
          >
            <rect width={view.qrSize} height={view.qrSize} fill="#ffffff" />
            <path d={view.qrPath} fill="#000000" />
          </svg>
          <p className="text-sm text-[color:var(--color-muted-foreground)]">Si le scan &eacute;choue, saisissez cette cl&eacute; :</p>
          <p className="break-all rounded-[var(--radius-rounded)] bg-[color:var(--color-page-background)] px-3 py-2 text-center font-mono text-base tracking-wider">
            {view.secret}
          </p>
        </div>
      ) : (
        <p className="text-sm text-[color:var(--color-muted-foreground)]">
          {recoveryMode
            ? "Sans votre téléphone, saisissez un de vos codes de secours. Chaque code ne sert qu’une fois."
            : "Saisissez le code à 6 chiffres affiché par votre application d’authentification."}
        </p>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          const formData = new FormData(event.currentTarget);
          startTransition(() => verifyAction(formData));
        }}
        className="space-y-3"
      >
        <label htmlFor="totp-code" className={labelClass}>
          {recoveryMode ? "Code de secours" : "Code à 6 chiffres"}
        </label>
        {recoveryMode ? (
          <input
            key="recovery"
            id="totp-code"
            name="code"
            ref={codeInputRef}
            type="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={19}
            required
            autoFocus
            placeholder="XXXX-XXXX-XXXX-XXXX"
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z2-7-]/g, "").slice(0, 19))}
            className={`${inputClass} text-center font-mono tracking-widest`}
          />
        ) : (
          <input
            key="totp"
            id="totp-code"
            name="code"
            ref={codeInputRef}
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            autoFocus
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
            className={`${inputClass} text-center font-mono tracking-widest`}
          />
        )}
        <button type="submit" disabled={busy || !codeReady} className={primaryButtonClass}>
          {verifying ? "Vérification…" : view.kind === "enroll" ? "Activer et se connecter" : "Se connecter"}
        </button>
        {verifyState.message ? <p role="alert" className={errorClass}>{verifyState.message}</p> : null}
      </form>

      {view.kind === "code" ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setCode("");
            setRecoveryInput(!recoveryInput);
          }}
          className={secondaryButtonClass}
        >
          {recoveryInput ? "Utiliser l’application d’authentification" : "Utiliser un code de secours"}
        </button>
      ) : null}

      {view.kind === "enroll" ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);
            setCode("");
            startTransition(() => startAction(formData));
          }}
          className="space-y-2"
        >
          <button type="submit" disabled={busy} className={secondaryButtonClass}>
            {starting ? "Préparation…" : "Générer un nouveau QR code"}
          </button>
          {startState.message ? <p role="alert" className={errorClass}>{startState.message}</p> : null}
        </form>
      ) : null}
    </div>
  );
}
