"use client";

import { useActionState, useEffect, useState } from "react";
import {
  adminDangerButtonClass,
  adminFieldClass,
  adminLabelClass,
  adminSecondaryButtonClass,
} from "@/components/admin-ui";
import { PendingLabel } from "@/components/pending-label";
import { deletePendingUniversityRequestAction, type DeleteRequestActionState } from "./actions";

const initialState: DeleteRequestActionState = {
  status: "idle",
  message: null,
};

export function DeleteRequestForm({
  universityId,
  universityName,
}: {
  universityId: string;
  universityName: string;
}) {
  const [state, formAction, pending] = useActionState(deletePendingUniversityRequestAction, initialState);
  const [isConfirming, setIsConfirming] = useState(false);
  const [password, setPassword] = useState("");

  useEffect(() => {
    if (state.status !== "idle") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- mot de passe effacé après chaque résultat d'action
      setPassword("");
    }
  }, [state]);

  if (!isConfirming) {
    return (
      <button
        type="button"
        onClick={() => setIsConfirming(true)}
        className={adminSecondaryButtonClass}
      >
        Supprimer la demande
      </button>
    );
  }

  return (
    <form action={formAction} className="space-y-3 rounded-lg border border-red-200 bg-red-50/50 p-4 text-left">
      <input type="hidden" name="universityId" value={universityId} />
      <p className="text-sm font-medium text-red-950">
        Supprimer définitivement la demande de {universityName} ?
      </p>
      <p className="text-xs text-red-900">
        L&apos;université et ses comptes admin seront supprimés. Aucun e-mail ne sera envoyé.
      </p>
      <div>
        <label htmlFor={`delete-request-password-${universityId}`} className={adminLabelClass}>
          Mot de passe de votre compte
        </label>
        <input
          id={`delete-request-password-${universityId}`}
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className={adminFieldClass}
        />
      </div>

      {state.message ? (
        <p role="alert" className="rounded-[var(--radius-rounded)] border border-red-300 bg-red-50 p-3 text-sm text-red-900">
          {state.message}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <button aria-busy={pending} type="submit" disabled={pending} className={adminDangerButtonClass}>
          <PendingLabel pending={pending} pendingText={"Suppression…"}>{"Confirmer la suppression"}</PendingLabel>
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            setIsConfirming(false);
            setPassword("");
          }}
          className={adminSecondaryButtonClass}
        >
          Annuler
        </button>
      </div>
    </form>
  );
}
