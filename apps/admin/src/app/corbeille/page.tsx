import { Trash2 } from "lucide-react";
import AdminPage from "@/components/admin-page";
import { AdminEmptyState } from "@/components/admin-ui";
import { DashboardTrashList } from "@/components/dashboard-trash";
import { requireAdminPermission } from "@/lib/authorization";
import { getSuperAdminDashboard } from "@/lib/dashboard-queries";

/** Corbeille du tableau de bord (accord du 29/11/2026) : universités retirées de l'accueil, à restaurer. Super admin seul. */
export default async function DashboardTrashPage() {
  await requireAdminPermission("dashboardTrash");

  const { universities } = await getSuperAdminDashboard();
  const hiddenAtFormatter = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short" });
  const trashed = universities.flatMap((univ) => (univ.dashboardHiddenAt === null ? [] : [{
    id: univ.id,
    displayName: univ.acronym ? `${univ.name} (${univ.acronym})` : univ.name,
    hiddenAtLabel: hiddenAtFormatter.format(univ.dashboardHiddenAt),
  }]));

  return (
    <AdminPage
      title="Corbeille"
      description="Universités retirées du tableau de bord. Rien n'est supprimé : restaurez-les à tout moment."
      breadcrumbs={[
        { label: "Accueil", href: "/" },
        { label: "Corbeille" },
      ]}
    >
      {trashed.length === 0 ? (
        <AdminEmptyState
          icon={Trash2}
          title="La corbeille est vide"
          description="Utilisez l'icône corbeille d'une carte sur l'accueil pour retirer une université du tableau de bord."
        />
      ) : (
        <DashboardTrashList universities={trashed} />
      )}
    </AdminPage>
  );
}
