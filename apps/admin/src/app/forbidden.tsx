import { redirect } from "next/navigation";
import { RefusalPage } from "@/components/refusal-page";
import { getAdminHostContext } from "@/lib/admin-host-context";
import {
  getCurrentUniversityAdminAccount,
  getUniversityAdminLoginUrl,
} from "@/lib/university-admin-account";
import { resolveForbiddenTarget } from "@/lib/university-admin-host.mjs";

export default async function ForbiddenPage() {
  const account = await getCurrentUniversityAdminAccount();
  const target = resolveForbiddenTarget(account, await getAdminHostContext());

  if (target === "pending") {
    redirect("/university-pending");
  }

  if (target === "partnership") {
    redirect("/partenariat");
  }

  // Hors de l'hôte de son université, pas de redirection (elle bouclerait) :
  // lien vers la connexion sur la bonne adresse.
  const universityLoginUrl = target === "university_host" && account !== null
    ? getUniversityAdminLoginUrl(account)
    : null;

  return (
    <RefusalPage title="Accès refusé" action={{ href: "/", label: "Retour à l’accueil" }}>
      <p>Vous n’êtes pas autorisé à accéder à cette page.</p>
      {universityLoginUrl !== null && (
        <p>
          Votre espace d’administration se trouve sur l’adresse de votre université :{" "}
          <a
            href={universityLoginUrl}
            className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400"
          >
            se connecter sur cette adresse
          </a>
          .
        </p>
      )}
    </RefusalPage>
  );
}
