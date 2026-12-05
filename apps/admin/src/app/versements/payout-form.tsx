"use client";

import { useActionState, useState } from "react";
import { adminAccentButtonClass, adminFieldClass, adminLabelClass, adminSecondaryButtonClass } from "@/components/admin-ui";
import { PendingLabel } from "@/components/pending-label";
import { recordUniversityPayoutAction, type RecordPayoutActionState } from "./actions";

const initialState: RecordPayoutActionState = { status: "idle", message: null };

/** Formulaire « Enregistrer un versement » d'une université (super admin seul). */
export function PayoutForm({
  universityId,
  universityName,
  defaultTransferredAt,
}: {
  universityId: string;
  universityName: string;
  defaultTransferredAt: string;
}) {
  const [state, formAction, pending] = useActionState(recordUniversityPayoutAction, initialState);
  const [open, setOpen] = useState(false);

  return (
    <div className="mt-4">
      {state.message ? (
        <p
          role={state.status === "success" ? "status" : "alert"}
          className={`mb-3 text-sm ${state.status === "success" ? "text-emerald-800" : "text-red-700"}`}
        >
          {state.message}
        </p>
      ) : null}
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className={adminAccentButtonClass}>
          Enregistrer un versement
        </button>
      ) : (
        <form action={formAction} className="grid gap-3 sm:grid-cols-3">
          <input type="hidden" name="universityId" value={universityId} />
          <div>
            <label htmlFor={`payout-amount-${universityId}`} className={adminLabelClass}>Montant (XOF)</label>
            <input
              id={`payout-amount-${universityId}`}
              name="amount"
              inputMode="numeric"
              autoComplete="off"
              required
              className={adminFieldClass}
            />
          </div>
          <div>
            <label htmlFor={`payout-reference-${universityId}`} className={adminLabelClass}>Référence du SMS</label>
            <input
              id={`payout-reference-${universityId}`}
              name="reference"
              autoComplete="off"
              required
              maxLength={64}
              className={adminFieldClass}
            />
          </div>
          <div>
            <label htmlFor={`payout-date-${universityId}`} className={adminLabelClass}>Date du transfert</label>
            <input
              id={`payout-date-${universityId}`}
              name="transferredAt"
              type="datetime-local"
              required
              defaultValue={defaultTransferredAt}
              className={adminFieldClass}
            />
          </div>
          <div className="flex flex-wrap gap-2 sm:col-span-3">
            <button type="submit" disabled={pending} className={adminAccentButtonClass}>
              <PendingLabel pending={pending} pendingText="Enregistrement…">
                Enregistrer le versement à {universityName}
              </PendingLabel>
            </button>
            <button type="button" disabled={pending} onClick={() => setOpen(false)} className={adminSecondaryButtonClass}>
              Annuler
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
