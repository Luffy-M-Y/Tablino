import { ShieldCheck } from "lucide-react";
import { AdminCard } from "@/components/admin-ui";
import AdminPage from "@/components/admin-page";
import { listActiveSuperAdmins, listAdminTotpResetTargets } from "@tablino/db";
import { requireAdminPermission } from "@/lib/authorization";
import { canRoleUseAdminPermission } from "@/lib/admin-permissions.mjs";
import { getRoleLabel } from "@/lib/admin-profile.mjs";
import { getAdminRevocationRows } from "@/lib/admin-revocation-view.mjs";
import { getAdminRevocationMessage } from "@/lib/admin-revocation-messages.mjs";
import { RevokeAdminForm } from "./revoke-form";
import { TotpResetRow } from "./totp-reset-form";

export default async function AdminsPage() {
  const actor = await requireAdminPermission("admins");
  const admins = await listActiveSuperAdmins();
  // Remise à zéro de la 2FA : super admin seul (l'éditeur ne voit pas cette section).
  const totpTargets = canRoleUseAdminPermission(actor.role, "totpReset") ? await listAdminTotpResetTargets() : null;
  const { rows, actorHasPassword } = getAdminRevocationRows(actor, admins);

  return (
    <AdminPage
      title="Admins"
      breadcrumbs={[
        { label: "Accueil", href: "/" },
        { label: "Admins" },
      ]}
      description="Gestion des comptes administrateurs MyTablino."
    >
      {!actorHasPassword ? (
        <div
          role="alert"
          className="mb-6 rounded-[var(--radius-rounded)] border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 shadow-[var(--shadow-subtle)]"
        >
          {getAdminRevocationMessage("no_password")}
        </div>
      ) : null}

      <AdminCard className="max-w-4xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[color:var(--admin-card-border)] text-[color:var(--color-muted-foreground)]">
                <th scope="col" className="pb-3 font-medium">
                  Adresse e-mail
                </th>
                <th scope="col" className="pb-3 font-medium">
                  Rôle
                </th>
                <th scope="col" className="pb-3 text-right font-medium">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[color:var(--admin-card-border)]">
              {rows.map((row) => (
                <tr key={row.id} className="align-middle">
                  <td className="py-4 font-medium text-[color:var(--color-text)]">
                    <div className="flex items-center gap-2">
                      <span>{row.email ?? "Sans e-mail"}</span>
                      {row.isSelf ? (
                        <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-800">
                          Vous
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="py-4 text-[color:var(--color-muted-foreground)]">
                    {row.roleLabel}
                  </td>
                  <td className="py-4 text-right">
                    {row.canRevoke ? (
                      actorHasPassword ? (
                        <RevokeAdminForm targetId={row.id} targetEmail={row.email} />
                      ) : (
                        <span className="text-xs text-[color:var(--color-muted-foreground)]">
                          Mot de passe requis
                        </span>
                      )
                    ) : null}
                  </td>
                </tr>
              ))}
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-6 text-center text-sm text-[color:var(--color-muted-foreground)]">
                    Aucun compte administrateur actif.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </AdminCard>

      {totpTargets !== null ? (
        <AdminCard className="mt-6 max-w-4xl">
          <div className="flex items-start gap-3 border-b border-[color:var(--admin-card-border)] pb-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-rounded)] bg-[color:var(--color-page-background)] text-[color:var(--color-primary)]">
              <ShieldCheck size={20} aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <h2 className="text-lg font-semibold">Double authentification des admins</h2>
              <p className="text-sm text-[color:var(--color-muted-foreground)]">
                Pour un admin qui a perdu son téléphone et ses codes de secours. La remise à zéro ferme ses sessions ;
                une nouvelle activation lui est demandée à sa prochaine connexion.
              </p>
            </div>
          </div>
          {totpTargets.length > 0 ? (
            <ul className="divide-y divide-[color:var(--admin-card-border)]">
              {totpTargets.map((target) => (
                <TotpResetRow
                  key={target.id}
                  targetId={target.id}
                  targetEmail={target.email}
                  roleLabel={getRoleLabel(target.role)}
                  universityName={target.universityName}
                  totpStatus={target.totpStatus}
                />
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm text-[color:var(--color-muted-foreground)]">
              Aucun compte administrateur actif.
            </p>
          )}
        </AdminCard>
      ) : null}
    </AdminPage>
  );
}
