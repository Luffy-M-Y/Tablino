"use client";

import { CheckCircle2, KeyRound, RefreshCw, ShieldCheck, Smartphone } from "lucide-react";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import {
  AdminCard,
  adminFieldClass,
  adminLabelClass,
  adminPrimaryButtonClass,
  adminSecondaryButtonClass,
} from "@/components/admin-ui";
import { RecoveryCodesPanel } from "@/components/recovery-codes-panel";
import {
  cancelTotpPhoneChangeAction,
  confirmTotpEnrollmentAction,
  confirmTotpPhoneChangeAction,
  regenerateRecoveryCodesAction,
  startTotpEnrollmentAction,
  startTotpPhoneChangeAction,
  type TotpEnrollState,
} from "./actions";

export type TotpQrView = { qrSize: number; qrPath: string; secret: string };

export type TotpEnrollView =
  | { kind: "none" }
  | ({ kind: "pending" } & TotpQrView)
  | { kind: "unreadable" }
  | { kind: "enabled"; unusedRecoveryCodes: number; phoneChangePending: boolean };

const initialState: TotpEnrollState = { status: "idle", message: null };

function Message({ state }: { state: TotpEnrollState }) {
  if (!state.message) return null;
  return (
    <p
      role={state.status === "error" ? "alert" : "status"}
      className={`text-sm font-medium ${state.status === "error" ? "text-red-700" : "text-green-800"}`}
    >
      {state.message}
    </p>
  );
}

function TotpQr({ qr, label }: { qr: TotpQrView; label: string }) {
  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start">
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${qr.qrSize} ${qr.qrSize}`}
        shapeRendering="crispEdges"
        className="h-56 w-56 shrink-0 rounded-[var(--radius-rounded)] border border-[color:var(--color-border)] bg-white"
      >
        <rect width={qr.qrSize} height={qr.qrSize} fill="#ffffff" />
        <path d={qr.qrPath} fill="#000000" />
      </svg>
      <div className="min-w-0 space-y-2 text-sm">
        <p className="flex items-center gap-2 font-medium">
          <KeyRound size={16} aria-hidden="true" />
          Saisie manuelle
        </p>
        <p className="text-[color:var(--color-muted-foreground)]">Si le scan échoue, saisissez cette clé :</p>
        <p className="break-all rounded-[var(--radius-rounded)] bg-[color:var(--color-page-background)] px-3 py-2 font-mono text-base tracking-wider">
          {qr.secret}
        </p>
      </div>
    </div>
  );
}

const isStepUpCode = (value: string) => /^[0-9]{6}$/.test(value) || value.replace(/-/g, "").length === 16;
const cleanStepUpCode = (value: string) => value.toUpperCase().replace(/[^0-9A-Z-]/g, "").slice(0, 19);

function PhoneChangeCard({ pending }: { pending: boolean }) {
  const [startState, startAction, starting] = useActionState(startTotpPhoneChangeAction, initialState);
  const [confirmState, confirmAction, confirming] = useActionState(confirmTotpPhoneChangeAction, initialState);
  const [cancelState, cancelAction, cancelling] = useActionState(cancelTotpPhoneChangeAction, initialState);
  const [oldCode, setOldCode] = useState("");
  const [newCode, setNewCode] = useState("");
  const [hiddenCodes, setHiddenCodes] = useState<string[] | null>(null);
  const oldInputRef = useRef<HTMLInputElement>(null);
  const newInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (startState.status === "error") oldInputRef.current?.select();
  }, [startState]);
  useEffect(() => {
    if (confirmState.status === "error") newInputRef.current?.select();
  }, [confirmState]);
  const busy = starting || confirming || cancelling;
  // Le QR code du nouveau secret vient seulement de la réponse de l'action (jamais relu depuis la base).
  const qr = pending ? startState.qr ?? null : null;
  // Nouveaux codes de secours du changement confirmé : affichés une seule fois.
  const newRecoveryCodes = !pending && confirmState.recoveryCodes !== hiddenCodes ? confirmState.recoveryCodes ?? null : null;

  const cancelForm = (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        setNewCode("");
        startTransition(() => cancelAction(formData));
      }}
    >
      <button type="submit" disabled={busy} className={adminSecondaryButtonClass}>
        {cancelling ? "Annulation…" : "Annuler, garder l’ancien téléphone"}
      </button>
    </form>
  );

  return (
    <AdminCard className="space-y-4">
      <div className="flex items-start gap-3">
        <Smartphone size={22} aria-hidden="true" className="mt-0.5 shrink-0 text-[color:var(--color-primary-text)]" />
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">Changer de téléphone</h2>
          <p className="text-sm text-[color:var(--color-muted-foreground)]">
            {!pending
              ? "Prouvez d’abord que c’est vous avec un code de l’ancien téléphone ou un code de secours. À la confirmation, de nouveaux codes de secours remplaceront les anciens."
              : "L’ancien téléphone reste valable tant que le nouveau n’est pas confirmé."}
          </p>
        </div>
      </div>

      {newRecoveryCodes !== null ? (
        <div className="space-y-4">
          <Message state={confirmState} />
          <RecoveryCodesPanel codes={newRecoveryCodes} buttonClassName={adminSecondaryButtonClass}>
            <button
              type="button"
              onClick={() => {
                setHiddenCodes(newRecoveryCodes);
                setOldCode("");
              }}
              className={`gap-2 ${adminPrimaryButtonClass}`}
            >
              <CheckCircle2 size={16} aria-hidden="true" />
              J’ai conservé mes codes
            </button>
          </RecoveryCodesPanel>
        </div>
      ) : !pending ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);
            setNewCode("");
            startTransition(() => startAction(formData));
          }}
          className="space-y-3"
        >
          {confirmState.status === "success" ? <Message state={confirmState} /> : null}
          <label htmlFor="phone-change-step-up" className={adminLabelClass}>
            Code de l’application d’authentification ou code de secours
          </label>
          <input
            id="phone-change-step-up"
            name="code"
            ref={oldInputRef}
            type="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={19}
            required
            value={oldCode}
            onChange={(event) => setOldCode(cleanStepUpCode(event.target.value))}
            className={`${adminFieldClass} block max-w-64 font-mono tracking-widest`}
          />
          <button type="submit" disabled={busy || !isStepUpCode(oldCode)} className={`gap-2 ${adminPrimaryButtonClass}`}>
            <Smartphone size={16} aria-hidden="true" />
            {starting ? "Vérification…" : "Changer de téléphone"}
          </button>
          <Message state={startState} />
        </form>
      ) : (
        <div className="space-y-6">
          {qr === null ? (
            <div className="space-y-2">
              <p className="text-sm">
                Un changement est en cours. Le QR code ne s’affiche qu’une fois : si vous l’avez scanné, saisissez le code
                du nouveau téléphone ; sinon, annulez puis recommencez.
              </p>
              <Message state={startState} />
            </div>
          ) : (
            <>
              <p className="text-sm">
                Sur le nouveau téléphone, ouvrez l’application d’authentification, ajoutez un compte, puis scannez ce code.
                Il ne s’affichera qu’une fois.
              </p>
              <TotpQr qr={qr} label="QR code du nouveau téléphone" />
            </>
          )}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const formData = new FormData(event.currentTarget);
              setOldCode("");
              startTransition(() => confirmAction(formData));
            }}
            className="space-y-3"
          >
            <label htmlFor="phone-change-code" className={adminLabelClass}>Code à 6 chiffres du nouveau téléphone</label>
            <input
              id="phone-change-code"
              name="code"
              ref={newInputRef}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              value={newCode}
              onChange={(event) => setNewCode(event.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
              className={`${adminFieldClass} block max-w-48 font-mono tracking-widest`}
            />
            <button type="submit" disabled={busy || newCode.length !== 6} className={`gap-2 ${adminPrimaryButtonClass}`}>
              <ShieldCheck size={16} aria-hidden="true" />
              {confirming ? "Vérification…" : "Confirmer le nouveau téléphone"}
            </button>
            {confirmState.status === "error" ? <Message state={confirmState} /> : null}
          </form>
          <div className="space-y-2 border-t border-[color:var(--color-border)] pt-4">
            {cancelForm}
            <Message state={cancelState} />
          </div>
        </div>
      )}
    </AdminCard>
  );
}

export function TotpEnrollForm({ view }: { view: TotpEnrollView }) {
  const [startState, startAction, starting] = useActionState(startTotpEnrollmentAction, initialState);
  const [confirmState, confirmAction, confirming] = useActionState(confirmTotpEnrollmentAction, initialState);
  const [regenerateState, regenerateAction, regenerating] = useActionState(regenerateRecoveryCodesAction, initialState);
  const [code, setCode] = useState("");
  const [stepUpCode, setStepUpCode] = useState("");
  const [hiddenCodes, setHiddenCodes] = useState<string[] | null>(null);
  const codeInputRef = useRef<HTMLInputElement>(null);
  const regenerateInputRef = useRef<HTMLInputElement>(null);
  // Code refusé : il reste affiché, sélectionné ; une frappe le remplace (comme /verify).
  useEffect(() => {
    if (confirmState.status === "error") codeInputRef.current?.select();
  }, [confirmState]);
  useEffect(() => {
    if (regenerateState.status === "error") regenerateInputRef.current?.select();
  }, [regenerateState]);
  const stepUpReady = isStepUpCode(stepUpCode);
  const busy = starting || confirming;

  if (view.kind === "enabled") {
    const shownCodes = regenerateState.recoveryCodes ?? confirmState.recoveryCodes ?? null;
    return (
      <div className="space-y-6">
        <AdminCard className="space-y-3">
          <div className="flex items-center gap-3">
            <CheckCircle2 size={24} aria-hidden="true" className="shrink-0 text-green-800" />
            <h2 className="text-lg font-semibold">Double authentification active</h2>
          </div>
          <p className="text-sm text-[color:var(--color-muted-foreground)]">
            Votre compte est protégé par un code à 6 chiffres de l’application d’authentification.
          </p>
          <Message state={confirmState} />
        </AdminCard>

        {shownCodes !== null && shownCodes !== hiddenCodes ? (
          <AdminCard>
            <RecoveryCodesPanel codes={shownCodes} buttonClassName={adminSecondaryButtonClass}>
              <button type="button" onClick={() => {
                setHiddenCodes(shownCodes);
                setStepUpCode("");
              }} className={`gap-2 ${adminPrimaryButtonClass}`}>
                <CheckCircle2 size={16} aria-hidden="true" />
                J’ai conservé mes codes
              </button>
            </RecoveryCodesPanel>
          </AdminCard>
        ) : (
          <AdminCard className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold">Codes de secours</h2>
              <p className="text-sm text-[color:var(--color-muted-foreground)]">
                {view.unusedRecoveryCodes === 0
                  ? "Aucun code de secours utilisable. Créez-en de nouveaux pour garder un accès sans votre téléphone."
                  : `Codes de secours restants : ${view.unusedRecoveryCodes} sur 10. Créer de nouveaux codes annule les anciens.`}
              </p>
            </div>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const formData = new FormData(event.currentTarget);
                startTransition(() => regenerateAction(formData));
              }}
              className="space-y-3"
            >
              <label htmlFor="recovery-step-up" className={adminLabelClass}>
                Code de l’application d’authentification ou code de secours
              </label>
              <input
                id="recovery-step-up"
                name="code"
                ref={regenerateInputRef}
                type="text"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={19}
                required
                value={stepUpCode}
                onChange={(event) => setStepUpCode(cleanStepUpCode(event.target.value))}
                className={`${adminFieldClass} block max-w-64 font-mono tracking-widest`}
              />
              <button type="submit" disabled={regenerating || !stepUpReady} className={`gap-2 ${adminPrimaryButtonClass}`}>
                <KeyRound size={16} aria-hidden="true" />
                {regenerating ? "Vérification…" : "Créer de nouveaux codes de secours"}
              </button>
              <Message state={regenerateState} />
            </form>
          </AdminCard>
        )}

        <PhoneChangeCard pending={view.phoneChangePending} />
      </div>
    );
  }

  const startForm = (label: string, primary: boolean) => (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        setCode("");
        startTransition(() => startAction(formData));
      }}
    >
      <button type="submit" disabled={busy} className={`gap-2 ${primary ? adminPrimaryButtonClass : adminSecondaryButtonClass}`}>
        {primary ? <ShieldCheck size={16} aria-hidden="true" /> : <RefreshCw size={16} aria-hidden="true" />}
        {starting ? "Préparation…" : label}
      </button>
    </form>
  );

  if (view.kind === "none" || view.kind === "unreadable") {
    return (
      <AdminCard className="space-y-4">
        <h2 className="text-lg font-semibold">Activer la double authentification</h2>
        <p className="text-sm text-[color:var(--color-muted-foreground)]">
          {view.kind === "unreadable"
            ? "L’activation en cours ne peut plus être lue. Recommencez pour obtenir un nouveau QR code."
            : "À chaque connexion, un code à 6 chiffres vous sera demandé. Installez d’abord une application d’authentification sur votre téléphone (Google Authenticator, Microsoft Authenticator, Aegis…)."}
        </p>
        {startForm(view.kind === "unreadable" ? "Recommencer l’activation" : "Activer", true)}
        <Message state={startState} />
      </AdminCard>
    );
  }

  return (
    <AdminCard className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">Scannez le QR code</h2>
        <p className="text-sm text-[color:var(--color-muted-foreground)]">
          Ouvrez votre application d’authentification, ajoutez un compte, puis scannez ce code.
        </p>
      </div>

      <TotpQr qr={view} label="QR code de la double authentification" />

      <form
        onSubmit={(event) => {
          event.preventDefault();
          const formData = new FormData(event.currentTarget);
          startTransition(() => confirmAction(formData));
        }}
        className="space-y-3"
      >
        <label htmlFor="totp-code" className={adminLabelClass}>Code à 6 chiffres</label>
        <input
          id="totp-code"
          name="code"
          ref={codeInputRef}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          value={code}
          onChange={(event) => setCode(event.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
          className={`${adminFieldClass} block max-w-48 font-mono tracking-widest`}
        />
        <button type="submit" disabled={busy || code.length !== 6} className={`gap-2 ${adminPrimaryButtonClass}`}>
          <ShieldCheck size={16} aria-hidden="true" />
          {confirming ? "Vérification…" : "Confirmer l’activation"}
        </button>
        <Message state={confirmState} />
      </form>

      <div className="space-y-2 border-t border-[color:var(--color-border)] pt-4">
        {startForm("Générer un nouveau QR code", false)}
        <Message state={startState} />
      </div>
    </AdminCard>
  );
}
