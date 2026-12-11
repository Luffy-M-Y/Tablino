import { isPayoutPhoneVerified, listUniversityPayoutOverview, listUniversityPayouts } from "@tablino/db";
import AdminPage from "@/components/admin-page";
import { requireAdminPermission } from "@/lib/authorization";
import { formatAmount } from "@/lib/format-amount.mjs";
import { decryptPayoutNumberWithEnv } from "@/lib/payout-encryption.mjs";
import { formatBurkinaPhoneForDisplay, hashPayoutPhone } from "@/lib/payout-phone-verification.mjs";
import { formatPayoutDateTimeValue, formatPayoutHistoryLabel } from "@/lib/university-payout-form.mjs";
import { PayoutForm } from "./payout-form";

// Versements faits à la main par le siège (accord du 05/12) : super admin seul.
export default async function PayoutsPage() {
  await requireAdminPermission("payouts");

  const overview = await listUniversityPayoutOverview();
  const rows = await Promise.all(overview.map(async (row) => {
    let phone: string | null = null;
    let verified = false;
    try {
      const plain = decryptPayoutNumberWithEnv(row.numberEncrypted);
      phone = formatBurkinaPhoneForDisplay(plain);
      const phoneHash = hashPayoutPhone(plain, process.env.PAYOUT_ENCRYPTION_KEY);
      verified = phoneHash !== null && await isPayoutPhoneVerified({ universityId: row.universityId, phoneHash });
    } catch {
      phone = null;
      verified = false;
    }
    // Historique en lecture seule (accord du 05/12), du plus récent au plus ancien.
    const history = await listUniversityPayouts(row.universityId);
    return { ...row, phone, verified, history };
  }));
  const defaultTransferredAt = formatPayoutDateTimeValue(new Date());
  const historyDateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" });

  return (
    <AdminPage
      title="Versements"
      breadcrumbs={[
        { label: "Accueil", href: "/" },
        { label: "Versements" },
      ]}
    >
      <p className="mb-6 max-w-3xl text-sm text-slate-600">
        Envoyez la somme depuis votre téléphone (Orange Money, Moov Money ou Wave), puis enregistrez ici le montant et la référence du SMS de l’opérateur.
        Un versement enregistré ne peut être ni modifié ni supprimé.
      </p>
      {rows.length === 0 ? (
        <p className="text-slate-600">Aucune université n’a encore de coordonnées de versement.</p>
      ) : (
        <ul className="space-y-4">
          {rows.map((row) => {
            const displayName = row.universityAcronym ? `${row.universityName} (${row.universityAcronym})` : row.universityName;
            const readable = Number.isFinite(row.dueXof);
            return (
              <li
                key={row.universityId}
                className="rounded-[var(--radius-rounded)] border border-[color:var(--color-border)] bg-white p-5 shadow-[var(--shadow-subtle)]"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">{displayName}</h2>
                    <p className="mt-1 text-sm text-slate-700">
                      {row.operator} · {row.phone ?? "Numéro illisible"} · {row.holderName}
                    </p>
                    <p className={`mt-1 text-sm font-medium ${row.verified ? "text-emerald-700" : "text-red-700"}`}>
                      {row.verified ? "Numéro vérifié" : "Numéro non vérifié"}
                    </p>
                  </div>
                  <dl className="grid grid-cols-3 gap-4 text-right text-sm">
                    <div>
                      <dt className="text-slate-500">Part gagnée</dt>
                      <dd className="font-medium text-slate-900">{readable ? formatAmount(row.earnedXof) : "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Déjà versé</dt>
                      <dd className="font-medium text-slate-900">{readable ? formatAmount(row.paidXof) : "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Reste dû</dt>
                      <dd className={`font-semibold ${readable && row.dueXof < 0 ? "text-red-700" : "text-emerald-700"}`}>
                        {readable ? formatAmount(row.dueXof) : "—"}
                      </dd>
                    </div>
                  </dl>
                </div>
                {row.history.length > 0 ? (
                  <details className="group mt-4 rounded-[var(--radius-rounded)] border border-[color:var(--color-border)]">
                    <summary className="cursor-pointer select-none px-4 py-2 text-sm font-medium text-slate-800">
                      {formatPayoutHistoryLabel(row.history.length)}
                    </summary>
                    <ul className="divide-y divide-[color:var(--color-border)] border-t border-[color:var(--color-border)] text-sm">
                      {row.history.map((payout) => (
                        <li key={payout.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2">
                          <span className="text-slate-600">
                            {historyDateFormat.format(payout.transferredAt)} &middot; {payout.operator} &middot; réf. {payout.operatorReference}
                          </span>
                          <span className="font-semibold tabular-nums text-slate-900">{formatAmount(payout.amountXof)}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
                {row.verified && readable && row.dueXof > 0 ? (
                  <PayoutForm
                    universityId={row.universityId}
                    universityName={row.universityAcronym ?? row.universityName}
                    defaultTransferredAt={defaultTransferredAt}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </AdminPage>
  );
}
