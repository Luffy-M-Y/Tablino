export const instant = false;

import type { Metadata } from "next";
import { LegalPage, LegalSection } from "@/components/vitrine/LegalPage";
import { CONTACT_EMAIL } from "@/lib/site-contact.mjs";

export const metadata: Metadata = { title: "Conditions d’utilisation — MyTablino" };

const linkClass = "font-semibold text-[color:var(--color-primary-text)] underline underline-offset-2";

export default async function ConditionsPage() {
  return (
    <LegalPage title="Conditions d’utilisation" intro="Les règles d’usage de MyTablino pour les étudiants et les universités.">
      <LegalSection title="Le service">
        <p>
          MyTablino est une archive numérique : chaque établissement inscrit y publie ses cours et devoirs,
          rangés par filière, niveau, année et matière, et ses étudiants les consultent et les téléchargent.
        </p>
      </LegalSection>

      <LegalSection title="Compte">
        <ul>
          <li>Un compte est personnel. Gardez votre mot de passe secret.</li>
          <li>Les informations données à l’inscription doivent être exactes.</li>
          <li>Une université privée peut exiger un code d’accès, remis par elle.</li>
          <li>Prévenez-nous à <a href={`mailto:${CONTACT_EMAIL}`} className={linkClass}>{CONTACT_EMAIL}</a> si vous pensez que votre compte est utilisé par quelqu’un d’autre.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Offres étudiantes">
        <ul>
          <li>Essai gratuit de 30 jours, une seule fois par étudiant.</li>
          <li>Offre Pro : 499 F CFA pour 30 jours, payée par Orange Money ou Moov Money via SasPay, sans frais pour l’étudiant.</li>
          <li>L’offre Pro n’est pas renouvelée automatiquement : vous choisissez de la payer à nouveau.</li>
          <li>Le prix affiché au moment du paiement est celui qui s’applique.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Universités">
        <p>
          L’université crée son espace, accepte les conditions de publication et désigne ses administrateurs.
          Elle publie seulement des documents qu’elle a le droit de diffuser et répond de leur contenu.
          Elle choisit si son espace est public ou réservé à ses étudiants munis d’un code.
        </p>
      </LegalSection>

      <LegalSection title="Usages interdits">
        <ul>
          <li>Partager son compte ou revendre l’accès aux documents.</li>
          <li>Republier les documents hors de MyTablino sans l’accord de l’université.</li>
          <li>Tenter d’accéder à l’espace d’une autre université ou au compte d’un autre utilisateur.</li>
          <li>Perturber le site ou contourner ses protections.</li>
        </ul>
        <p>En cas de manquement, le compte peut être suspendu ou supprimé.</p>
      </LegalSection>

      <LegalSection title="Disponibilité et responsabilité">
        <p>
          Nous faisons notre possible pour que le site reste disponible et que les fichiers soient
          conservés, sans pouvoir garantir l’absence de toute interruption. Les documents sont publiés sous
          la responsabilité de chaque université.
        </p>
      </LegalSection>

      <LegalSection title="Données personnelles">
        <p>
          Voir la <a href="/confidentialite" className={linkClass}>politique de confidentialité</a> et la{" "}
          <a href="/cookies" className={linkClass}>page Cookies</a>.
        </p>
      </LegalSection>

      <LegalSection title="Modifications et droit applicable">
        <p>
          Ces conditions peuvent évoluer ; la date de mise à jour figure en haut de la page. Elles sont
          soumises au droit du Burkina Faso.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
