import type { ReactNode } from "react";
import { BookOpen, Clock, ClipboardList, MonitorSmartphone, Users, type LucideIcon } from "lucide-react";

type UniversityOverview = {
  name: string;
  acronym: string | null;
  status: string;
  studentsCount: number;
  publishedResourcesCount: number;
  publishedAssignmentsCount: number;
  openSessionsCount: number;
  lastActivityAt: Date | null;
};

const STATUS_STYLES: Record<string, { label: string; className: string }> = {
  pending: { label: "En attente", className: "bg-amber-100 text-amber-800" },
  approved: { label: "Validée", className: "bg-blue-100 text-blue-800" },
  active: { label: "Active", className: "bg-emerald-100 text-emerald-800" },
};

const activityFormatter = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short" });

function Stat({ icon: Icon, value, label, title }: { icon: LucideIcon; value: number; label: string; title?: string }) {
  return (
    <div className="flex items-center gap-3" title={title}>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[color:var(--admin-icon-background)] text-[color:var(--admin-icon-color)]">
        <Icon size={18} aria-hidden="true" />
      </span>
      <div className="flex min-w-0 flex-col-reverse">
        <dt className="text-xs leading-snug text-[color:var(--color-muted-foreground)]">{label}</dt>
        <dd className="text-lg font-semibold leading-tight text-[color:var(--color-text)] tabular-nums">{value}</dd>
      </div>
    </div>
  );
}

/** Carte d'une université sur le tableau de bord du super admin : statut, chiffres clés, dernière activité. */
export function UniversityOverviewCard({ university, action }: { university: UniversityOverview; action?: ReactNode }) {
  const status = STATUS_STYLES[university.status] ?? {
    label: university.status,
    className: "bg-slate-100 text-slate-700",
  };
  const activity = university.lastActivityAt ? activityFormatter.format(university.lastActivityAt) : null;

  return (
    <article className="flex h-full flex-col rounded-[var(--radius-rounded)] border border-[color:var(--admin-card-border)] bg-[color:var(--admin-card-background)] p-5 shadow-[var(--admin-card-shadow)]">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold leading-snug text-[color:var(--color-text)]">{university.name}</h3>
          {university.acronym ? (
            <p className="mt-0.5 text-sm font-medium text-[color:var(--color-muted-foreground)]">{university.acronym}</p>
          ) : null}
        </div>
        <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${status.className}`}>
          {status.label}
        </span>
      </header>

      <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4">
        <Stat icon={Users} value={university.studentsCount} label="Étudiants" />
        <Stat icon={BookOpen} value={university.publishedResourcesCount} label="Ressources publiées" />
        <Stat icon={ClipboardList} value={university.publishedAssignmentsCount} label="Devoirs publiés" />
        <Stat
          icon={MonitorSmartphone}
          value={university.openSessionsCount}
          label="Sessions ouvertes"
          title="Sessions ouvertes non expirées"
        />
      </dl>

      <div className="mt-auto pt-5">
        <div className="flex items-center justify-between gap-3 border-t border-[color:var(--admin-card-border)] pt-4">
          <p className="flex min-w-0 items-center gap-2 text-sm text-[color:var(--color-muted-foreground)]">
            <Clock size={16} aria-hidden="true" className="shrink-0" />
            {activity ? (
              <span className="whitespace-nowrap">Dernière activité : {activity}</span>
            ) : (
              <span>Aucune activité</span>
            )}
          </p>
          {action}
        </div>
      </div>
    </article>
  );
}
