"use client";

import { Loader2, RotateCcw, Trash2 } from "lucide-react";
import { useFormStatus } from "react-dom";
import { setUniversityDashboardHiddenAction } from "@/app/dashboard-trash-actions";
import { adminIconButtonClass, adminSecondaryButtonClass } from "@/components/admin-ui";

function TrashSubmit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      aria-label={label}
      title="Mettre à la corbeille"
      className={`${adminIconButtonClass} hover:border-red-300 hover:bg-red-50 hover:text-red-700`}
    >
      {pending ? <Loader2 size={16} aria-hidden="true" className="animate-spin" /> : <Trash2 size={16} aria-hidden="true" />}
    </button>
  );
}

/** Bouton « Mettre à la corbeille » d'une carte université (super admin seul). */
export function DashboardTrashButton({ universityId, universityName }: { universityId: string; universityName: string }) {
  return (
    <form action={setUniversityDashboardHiddenAction}>
      <input type="hidden" name="universityId" value={universityId} />
      <input type="hidden" name="hidden" value="1" />
      <TrashSubmit label={`Mettre ${universityName} à la corbeille`} />
    </form>
  );
}

function RestoreSubmit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending} className={adminSecondaryButtonClass}>
      {pending ? <Loader2 size={16} aria-hidden="true" className="animate-spin" /> : <RotateCcw size={16} aria-hidden="true" />}
      Restaurer
    </button>
  );
}

type TrashedUniversity = { id: string; displayName: string; hiddenAtLabel: string };

/** Liste des universités retirées du tableau de bord (page /corbeille), avec « Restaurer ». */
export function DashboardTrashList({ universities }: { universities: TrashedUniversity[] }) {
  return (
    <ul className="divide-y divide-[color:var(--admin-card-border)] rounded-[var(--radius-rounded)] border border-[color:var(--admin-card-border)] bg-[color:var(--admin-card-background)] shadow-[var(--admin-card-shadow)]">
      {universities.map((university) => (
        <li key={university.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="font-medium text-[color:var(--color-text)]">{university.displayName}</p>
            <p className="text-sm text-[color:var(--color-muted-foreground)]">Retirée le {university.hiddenAtLabel}</p>
          </div>
          <form action={setUniversityDashboardHiddenAction} className="shrink-0">
            <input type="hidden" name="universityId" value={university.id} />
            <input type="hidden" name="hidden" value="0" />
            <RestoreSubmit />
          </form>
        </li>
      ))}
    </ul>
  );
}
