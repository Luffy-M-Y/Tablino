import { Wallet } from "lucide-react";
import { formatAmount } from "@/lib/format-amount.mjs";

type UniversityPayoutsCardProps = {
  balance: { earnedXof: number; paidXof: number; dueXof: number } | null;
  payouts: Array<{
    id: string;
    amountXof: number;
    operator: string;
    operatorReference: string;
    transferredAt: Date;
  }>;
};

const SHOWN_PAYOUTS = 10;

/** Accueil d'une université active : versements reçus du siège et reste dû (accord du 05/12). */
export function UniversityPayoutsCard({ balance, payouts }: UniversityPayoutsCardProps) {
  const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" });
  const shown = payouts.slice(0, SHOWN_PAYOUTS);

  return (
    <section
      aria-labelledby="university-payouts-heading"
      className="mb-6 rounded-[var(--radius-rounded)] border border-[color:var(--admin-card-border)] bg-[color:var(--admin-card-background)] p-4 shadow-[var(--admin-card-shadow)]"
    >
      <h2 id="university-payouts-heading" className="mb-3 flex items-center gap-2 text-sm font-semibold text-[color:var(--color-text)]">
        <span className="flex size-8 items-center justify-center rounded-lg bg-[color:var(--admin-icon-background)] text-[color:var(--admin-icon-color)]">
          <Wallet size={16} aria-hidden="true" />
        </span>
        Versements reçus
      </h2>
      {balance ? (
        <dl className="mb-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-[color:var(--color-muted-foreground)]">Votre part des paiements</dt>
            <dd className="text-lg font-semibold tabular-nums text-[color:var(--color-text)]">{formatAmount(balance.earnedXof)}</dd>
          </div>
          <div>
            <dt className="text-[color:var(--color-muted-foreground)]">Déjà reçu</dt>
            <dd className="text-lg font-semibold tabular-nums text-[color:var(--color-text)]">{formatAmount(balance.paidXof)}</dd>
          </div>
          <div>
            <dt className="text-[color:var(--color-muted-foreground)]">Reste à recevoir</dt>
            <dd className="text-lg font-semibold tabular-nums text-[color:var(--color-text)]">{formatAmount(Math.max(balance.dueXof, 0))}</dd>
          </div>
        </dl>
      ) : (
        <p className="mb-4 text-sm text-[color:var(--color-muted-foreground)]">Le solde n’est pas disponible.</p>
      )}
      {shown.length === 0 ? (
        <p className="text-sm text-[color:var(--color-muted-foreground)]">Aucun versement pour l’instant.</p>
      ) : (
        <ul className="divide-y divide-[color:var(--admin-card-border)] text-sm">
          {shown.map((payout) => (
            <li key={payout.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
              <span className="text-[color:var(--color-muted-foreground)]">
                {dateFormat.format(payout.transferredAt)} &middot; {payout.operator} &middot; réf. {payout.operatorReference}
              </span>
              <span className="font-semibold tabular-nums text-[color:var(--color-text)]">{formatAmount(payout.amountXof)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
