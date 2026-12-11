export const instant = false;

import type { Metadata } from "next";
import { LegalPage, LegalSection, LegalValue } from "@/components/vitrine/LegalPage";
import { CONTACT_EMAIL } from "@/lib/site-contact.mjs";
import { LEGAL_PUBLISHER } from "@/lib/site-legal.mjs";

export const metadata: Metadata = { title: "Politique de confidentialité — MyTablino" };

const linkClass = "font-semibold text-[color:var(--color-primary-text)] underline underline-offset-2";

export default async function ConfidentialitePage() {
  return (
    <LegalPage
      title="Politique de confidentialité"
      intro="Les données que MyTablino collecte, pourquoi, qui les reçoit et quels sont vos droits, selon la loi n°001-2021/AN du 30 mars 2021."
    >
      <LegalSection title="Responsable du traitement">
        <p>
          <LegalValue value={LEGAL_PUBLISHER.name} />, éditeur de MyTablino (voir les{" "}
          <a href="/mentions-legales" className={linkClass}>mentions légales</a>). Contact :{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className={linkClass}>{CONTACT_EMAIL}</a>.
        </p>
      </LegalSection>

      <LegalSection title="Données collectées">
        <p>Étudiants :</p>
        <ul>
          <li>nom et adresse e-mail ;</li>
          <li>mot de passe, enregistré sous une forme non réversible (jamais en clair) ;</li>
          <li>université de rattachement et, si elle l’exige, le code d’accès utilisé ;</li>
          <li>avec la connexion Google : le nom, l’adresse e-mail et la photo transmis par Google ;</li>
          <li>abonnement : essai gratuit, offre Pro et leurs dates.</li>
        </ul>
        <p>Administrateurs d’université :</p>
        <ul>
          <li>nom, adresse e-mail et numéro de téléphone ;</li>
          <li>nom, sigle, localité et adresse de l’université ;</li>
          <li>coordonnées de versement, enregistrées chiffrées ;</li>
          <li>double authentification : secret et codes de secours, enregistrés protégés.</li>
        </ul>
        <p>Pour tous :</p>
        <ul>
          <li>paiements : référence de la transaction, montant et date (le numéro de paiement mobile est saisi chez SasPay, pas chez nous) ;</li>
          <li>données techniques : adresse IP et journaux de sécurité, pour limiter les abus et vérifier que vous n’êtes pas un robot.</li>
        </ul>
        <p>
          Les champs marqués comme obligatoires sont nécessaires pour créer le compte. Sans eux, le compte
          ne peut pas être créé. Nous ne collectons aucune donnée sensible au sens de la loi.
        </p>
      </LegalSection>

      <LegalSection title="Pourquoi nous les utilisons">
        <ul>
          <li>créer et gérer votre compte, et vous donner accès aux cours de votre université ;</li>
          <li>gérer l’essai gratuit, l’offre Pro et les paiements ;</li>
          <li>vous envoyer les e-mails du service : vérification d’adresse, mot de passe oublié, invitations ;</li>
          <li>protéger les comptes et le site : limites anti-abus, double authentification des administrateurs.</li>
        </ul>
        <p>
          Ces traitements sont nécessaires à l’exécution du service que vous demandez (art. 13 de la loi).
          Nous n’envoyons aucune publicité et aucune prospection sans votre accord préalable (art. 14).
          Nous ne vendons pas vos données et ne faisons aucun profilage.
        </p>
      </LegalSection>

      <LegalSection title="Qui reçoit vos données">
        <ul>
          <li>les administrateurs de votre université, pour la gestion de son espace ;</li>
          <li>Supabase : base de données ;</li>
          <li>Cloudflare : stockage des fichiers, réseau et vérification anti-robot (Turnstile) ;</li>
          <li>Brevo : envoi des e-mails du service ;</li>
          <li>Google : seulement si vous choisissez la connexion Google ;</li>
          <li>SasPay : paiement de l’offre Pro (nous lui transmettons votre nom et votre adresse e-mail) ;</li>
          <li>l’hébergeur du serveur : <LegalValue value={LEGAL_PUBLISHER.hostName} />.</li>
        </ul>
        <p>Ces prestataires traitent les données pour notre compte, selon nos instructions (art. 11).</p>
      </LegalSection>

      <LegalSection title="Transferts hors du Burkina Faso">
        <p>
          Plusieurs de ces prestataires traitent les données hors du Burkina Faso (Europe, États-Unis,
          Côte d’Ivoire). Ces transferts sont soumis à l’autorisation préalable de la Commission de
          l’informatique et des libertés (CIL), selon les articles 42 à 44 de la loi. Les échanges sont
          chiffrés (HTTPS) et les données les plus sensibles sont chiffrées au repos.
        </p>
      </LegalSection>

      <LegalSection title="Durée de conservation">
        <ul>
          <li>compte : tant qu’il existe, puis suppression sur votre demande ;</li>
          <li>liens de vérification et de mot de passe oublié : 30 minutes au plus ;</li>
          <li>codes d’accès d’une université : 24 heures ;</li>
          <li>paiements : le temps exigé par les obligations comptables ;</li>
          <li>journal des remises à zéro de la double authentification : 12 mois.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Vos droits">
        <p>Vous pouvez à tout moment :</p>
        <ul>
          <li>accéder à vos données et en obtenir une copie (art. 17) ;</li>
          <li>les faire rectifier, compléter ou supprimer (art. 21) ;</li>
          <li>vous opposer à leur traitement pour un motif légitime (art. 20) ;</li>
          <li>retirer un accord donné, pour tout usage qui en demande un.</li>
        </ul>
        <p>
          Écrivez à <a href={`mailto:${CONTACT_EMAIL}`} className={linkClass}>{CONTACT_EMAIL}</a> depuis
          l’adresse de votre compte. Nous répondons dans un délai de deux mois au plus. Pour un mineur, ces
          droits sont exercés par ses parents ou son représentant légal. Vous pouvez aussi saisir la CIL du
          Burkina Faso.
        </p>
      </LegalSection>

      <LegalSection title="Sécurité">
        <p>
          Connexions chiffrées, mots de passe jamais stockés en clair, double authentification obligatoire
          pour les administrateurs, coordonnées de versement chiffrées, accès limité aux personnes habilitées.
        </p>
      </LegalSection>

      <LegalSection title="Cookies">
        <p>
          MyTablino n’utilise que des cookies nécessaires au service. Voir la{" "}
          <a href="/cookies" className={linkClass}>page Cookies</a>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
