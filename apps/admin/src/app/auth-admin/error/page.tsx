import { RefusalPage } from "@/components/refusal-page";

export default function AuthAdminErrorPage() {
  return (
    <RefusalPage kicker="Accès refusé" title="Erreur de connexion">
      <p>La connexion a échoué. Recommencez depuis la page de connexion de votre espace d&apos;administration.</p>
    </RefusalPage>
  );
}
