import { listPendingPayoutPhoneManualRequests, listPendingUniversitiesForApproval } from "@tablino/db";
import AdminPage from "@/components/admin-page";
import { requireAdminPermission } from "@/lib/authorization";
import { parseApprovalNotice } from "@/lib/approval-messages.mjs";
import { decryptPayoutNumberWithEnv } from "@/lib/payout-encryption.mjs";
import { formatBurkinaPhoneForDisplay, parsePayoutPhoneDecisionNotice } from "@/lib/payout-phone-verification.mjs";
import { decidePayoutPhoneManualRequestAction } from "./actions";
import { ApprovalForm } from "./approval-form";
import { DeleteRequestForm } from "./delete-request-form";
import { ClearNoticeParams } from "@/components/clear-notice-params";

// Paramètres des messages de validation et de numéro : retirés de l'adresse après affichage.
const APPROVAL_NOTICE_PARAMS = ["status", "share", "name", "emailStatus", "recipients", "reason", "numero"];

export default async function ApprovalsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requireAdminPermission("approvals");
  const canDelete = actor.role === "super_admin";

  const [pendingUniversities, rawParams, phoneRequests] = await Promise.all([
    listPendingUniversitiesForApproval(),
    searchParams ? searchParams : Promise.resolve(undefined),
    // Numéros à vérifier (accord du 04/12) : le super admin seul voit le numéro en clair.
    canDelete ? listPendingPayoutPhoneManualRequests() : Promise.resolve([]),
  ]);

  const notice = parseApprovalNotice(rawParams);
  const phoneNotice = canDelete ? parsePayoutPhoneDecisionNotice(rawParams) : null;
  const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short" });
  const phoneItems = phoneRequests.map((item) => {
    let phone: string | null = null;
    try {
      phone = formatBurkinaPhoneForDisplay(decryptPayoutNumberWithEnv(item.phoneEncrypted));
    } catch {
      phone = null;
    }
    return { ...item, phone };
  });

  return (
    <AdminPage
      title="Validation des universités"
      breadcrumbs={[
        { label: "Accueil", href: "/" },
        { label: "Validations" },
      ]}
    >
      <ClearNoticeParams names={APPROVAL_NOTICE_PARAMS} />
      {notice?.kind === "success" && (
        <div
          role="status"
          className="mb-6 rounded-[var(--radius-rounded)] border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950 shadow-[var(--shadow-subtle)]"
        >
          <p className="font-semibold text-emerald-900">{notice.successMessage}</p>
          {notice.emailNotice?.type === "success" && (
            <p className="mt-1 text-emerald-800">{notice.emailNotice.text}</p>
          )}
          {notice.emailNotice?.type === "warning" && (
            <p className="mt-2 font-medium text-amber-800">{notice.emailNotice.text}</p>
          )}
        </div>
      )}

      {notice?.kind === "error" && (
        <div
          role="alert"
          className="mb-6 rounded-[var(--radius-rounded)] border border-red-300 bg-red-50 p-4 text-sm text-red-900 shadow-[var(--shadow-subtle)]"
        >
          <p className="font-semibold">{notice.errorMessage}</p>
        </div>
      )}

      {phoneNotice ? (
        <div
          role={phoneNotice.kind === "error" ? "alert" : "status"}
          className={
            "mb-6 rounded-[var(--radius-rounded)] border p-4 text-sm font-semibold shadow-[var(--shadow-subtle)] "
            + (phoneNotice.kind === "success"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : phoneNotice.kind === "warning"
                ? "border-amber-300 bg-amber-50 text-amber-900"
                : "border-red-300 bg-red-50 text-red-900")
          }
        >
          {phoneNotice.text}
        </div>
      ) : null}

      {canDelete && phoneItems.length > 0 ? (
        <section aria-labelledby="phone-requests-title" className="mb-8">
          <h2 id="phone-requests-title" className="mb-3 text-lg font-semibold text-slate-900">
            Numéros Mobile Money à vérifier
          </h2>
          <p className="mb-4 text-sm text-slate-600">
            Ces universités n’ont pas WhatsApp sur leur numéro. Faites un petit dépôt test, puis validez si le dépôt est arrivé.
            La validation n’accepte rien à la place de l’université : elle débloque son contrat si le partenariat est en attente, ou confirme son numéro de versement si elle est active.
          </p>
          <ul className="space-y-4">
            {phoneItems.map((item) => (
              <li
                key={item.id}
                className="flex flex-col justify-between gap-4 rounded-[var(--radius-rounded)] border border-amber-300 bg-white p-6 shadow-[var(--shadow-subtle)] md:flex-row md:items-center"
              >
                <div>
                  <h3 className="text-base font-semibold text-[color:var(--color-university-primary)]">
                    {item.universityName}
                    {item.universityAcronym ? (
                      <span className="ml-2 text-sm font-normal text-slate-500">({item.universityAcronym})</span>
                    ) : null}
                  </h3>
                  <p className="mt-2 font-mono text-lg font-semibold tracking-wide text-slate-900">
                    {item.phone ?? "Numéro illisible : refusez la demande."}
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    Demandé par {item.requesterName || item.requesterEmail || "un compte supprimé"}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">Le {dateFormat.format(new Date(item.createdAt))}</p>
                </div>
                <form action={decidePayoutPhoneManualRequestAction} className="flex flex-wrap gap-2">
                  <input type="hidden" name="requestId" value={item.id} />
                  <button
                    type="submit"
                    name="decision"
                    value="approved"
                    disabled={item.phone === null}
                    className="rounded-[var(--radius-rounded)] bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
                  >
                    Valider
                  </button>
                  <button
                    type="submit"
                    name="decision"
                    value="rejected"
                    className="rounded-[var(--radius-rounded)] border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-800 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
                  >
                    Refuser
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-label="Universités en attente de validation">
        {pendingUniversities.length === 0 ? (
          <div className="rounded-[var(--radius-rounded)] border border-[color:var(--color-border)] bg-white p-6 text-slate-600 shadow-[var(--shadow-subtle)]">
            <p>Aucune université en attente.</p>
          </div>
        ) : (
          <ul className="space-y-4">
            {pendingUniversities.map((item) => (
              <li
                key={item.universityId}
                className="flex flex-col justify-between gap-4 rounded-[var(--radius-rounded)] border border-[color:var(--color-border)] bg-white p-6 shadow-[var(--shadow-subtle)] md:flex-row md:items-center"
              >
                <div>
                  <h2 className="text-lg font-semibold text-[color:var(--color-university-primary)]">
                    {item.name}
                    {item.acronym ? (
                      <span className="ml-2 text-sm font-normal text-slate-500">
                        ({item.acronym})
                      </span>
                    ) : null}
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Administrateur : {item.adminName || item.adminEmail}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Demande soumise le{" "}
                    {new Intl.DateTimeFormat("fr-FR", {
                      dateStyle: "long",
                      timeStyle: "short",
                    }).format(new Date(item.createdAt))}
                  </p>
                </div>
                <div className="flex w-full flex-col gap-3 md:w-auto md:items-end">
                  <ApprovalForm universityId={item.universityId} />
                  {canDelete ? (
                    <DeleteRequestForm universityId={item.universityId} universityName={item.name} />
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AdminPage>
  );
}
