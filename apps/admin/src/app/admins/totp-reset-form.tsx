"use client";

import { CircleCheck, CircleDashed, CircleDot, KeyRound, RotateCcw, ShieldAlert } from "lucide-react";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import {
  adminDangerButtonClass,
  adminFieldClass,
  adminLabelClass,
  adminSecondaryButtonClass,
} from "@/components/admin-ui";
import { PendingLabel } from "@/components/pending-label";
import { resetAdminTotpAction, type ResetTotpActionState } from "./actions";

const initialState: ResetTotpActionState = { status: "idle", message: null };

type TotpStatus = "none" | "pending" | "enabled";

const STATUS_BADGES: Record<TotpStatus, { label: string; className: string; Icon: typeof CircleCheck }> = {
  enabled: { label: "Active", className: "border-emerald-200 bg-emerald-50 text-emerald-800", Icon: CircleCheck },
  pending: { label: "En cours", className: "border-amber-200 bg-amber-50 text-amber-900", Icon: CircleDot },
  none: {
    label: "Non activée",
    className: "border-[color:var(--color-input-border)] bg-[color:var(--color-page-background)] text-[color:var(--color-muted-foreground)]",
    Icon: CircleDashed,
  },
};

/** Ligne d'un admin : identité, état de la 2FA, remise à zéro confirmée par le code du super admin. */
export function TotpResetRow({
  targetId,
  targetEmail,
  roleLabel,
  universityName,
  totpStatus,
}: {
  targetId: string;
  targetEmail: string;
  roleLabel: string;
  universityName: string | null;
  totpStatus: TotpStatus;
}) {
  // Toujours monté : après la remise à zéro, la ligne se met à jour et le message reste.
  const [state, formAction, pending] = useActionState(resetAdminTotpAction, initialState);
  const [isConfirming, setIsConfirming] = useState(false);
  const [code, setCode] = useState("");
  const codeInputRef = useRef<HTMLInputElement>(null);
  // Code refusé : il reste affiché, sélectionné ; une frappe le remplace.
  useEffect(() => {
    if (state.status === "error") codeInputRef.current?.select();
  }, [state]);
  const codeReady = /^[0-9]{6}$/.test(code) || code.replace(/-/g, "").length === 16;
  const enrolled = totpStatus !== "none";
  const showPanel = isConfirming && enrolled && state.status !== "success";
  const badge = STATUS_BADGES[totpStatus];
  const panelId = `totp-reset-panel-${targetId}`;

  return (
    <li className="py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[color:var(--color-page-background)] text-sm font-semibold uppercase text-[color:var(--color-text)]"
          >
            {targetEmail.charAt(0)}
          </span>
          <div className="min-w-0">
            <p className="truncate font-medium text-[color:var(--color-text)]" title={targetEmail}>{targetEmail}</p>
            <p className="text-sm text-[color:var(--color-muted-foreground)]">
              {roleLabel}
              {universityName ? <> &middot; {universityName}</> : null}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3 pl-[3.25rem] sm:pl-0">
          <span
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold ${badge.className}`}
          >
            <badge.Icon size={14} aria-hidden="true" />
            <span className="sr-only">Double authentification : </span>
            {badge.label}
          </span>
          {enrolled && state.status !== "success" ? (
            <button
              type="button"
              aria-expanded={showPanel}
              aria-controls={panelId}
              onClick={() => {
                setIsConfirming(!isConfirming);
                setCode("");
              }}
              className={`gap-2 whitespace-nowrap ${adminSecondaryButtonClass} text-red-700 hover:border-red-300 hover:bg-red-50`}
            >
              <RotateCcw size={16} aria-hidden="true" />
              Remettre à zéro
            </button>
          ) : null}
        </div>
      </div>

      {state.status === "success" && state.message ? (
        <p role="status" className="mt-3 flex items-center gap-2 text-sm font-medium text-emerald-800 sm:pl-[3.25rem]">
          <CircleCheck size={16} aria-hidden="true" className="shrink-0" />
          {state.message}
        </p>
      ) : null}

      {showPanel ? (
        <form
          id={panelId}
          onSubmit={(event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);
            startTransition(() => formAction(formData));
          }}
          className="mt-4 space-y-4 rounded-[var(--radius-rounded)] border border-red-200 bg-red-50/40 p-4 sm:ml-[3.25rem]"
        >
          <input type="hidden" name="targetId" value={targetId} />
          <div className="flex gap-3">
            <ShieldAlert size={20} aria-hidden="true" className="mt-0.5 shrink-0 text-red-700" />
            <div className="space-y-1 text-sm">
              <p className="font-semibold text-red-950">Remettre à zéro la double authentification ?</p>
              <ul className="list-disc space-y-0.5 pl-4 text-[color:var(--color-text)]">
                <li>Toutes les sessions de ce compte sont fermées.</li>
                <li>Ses codes de secours sont supprimés.</li>
                <li>Une nouvelle activation est demandée à sa prochaine connexion.</li>
              </ul>
            </div>
          </div>

          <div className="max-w-sm">
            <label htmlFor={`totp-reset-code-${targetId}`} className={adminLabelClass}>
              Votre code de l’application d’authentification ou un code de secours
            </label>
            <div className="relative">
              <KeyRound
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[color:var(--color-muted-foreground)]"
              />
              <input
                id={`totp-reset-code-${targetId}`}
                name="code"
                ref={codeInputRef}
                type="text"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={19}
                required
                autoFocus
                aria-invalid={state.status === "error"}
                aria-describedby={state.status === "error" ? `totp-reset-error-${targetId}` : undefined}
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^0-9A-Z-]/g, "").slice(0, 19))}
                className={`${adminFieldClass} pl-9 font-mono tracking-widest`}
              />
            </div>
            {state.status === "error" && state.message ? (
              <p id={`totp-reset-error-${targetId}`} role="alert" className="mt-2 text-sm font-medium text-red-700">
                {state.message}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button aria-busy={pending} type="submit" disabled={pending || !codeReady} className={adminDangerButtonClass}>
              <PendingLabel pending={pending} pendingText="Remise à zéro…">Confirmer la remise à zéro</PendingLabel>
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setIsConfirming(false);
                setCode("");
              }}
              className={adminSecondaryButtonClass}
            >
              Annuler
            </button>
          </div>
        </form>
      ) : null}
    </li>
  );
}
