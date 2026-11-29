export const instant = false;

import type { Metadata } from "next";
import { LegalPage, LegalSection, LegalValue } from "@/components/vitrine/LegalPage";
import { CONTACT_EMAIL, CONTACT_PHONE_E164, formatContactPhone } from "@/lib/site-contact.mjs";
import { LEGAL_PUBLISHER } from "@/lib/site-legal.mjs";

export const metadata: Metadata = { title: "Mentions légales — MyTablino" };

export default async function MentionsLegalesPage() {
  return (
    <LegalPage title="Mentions légales" intro="Qui édite MyTablino, qui l’héberge et comment nous joindre.">
      <LegalSection title="Éditeur du site">
        <ul>
          <li>Nom ou dénomination : <LegalValue value={LEGAL_PUBLISHER.name} /></li>
          <li>Forme : <LegalValue value={LEGAL_PUBLISHER.legalForm} /></li>
          <li>Adresse : <LegalValue value={LEGAL_PUBLISHER.address} /></li>
          <li>Immatriculation (RCCM, IFU) : <LegalValue value={LEGAL_PUBLISHER.registration} /></li>
          <li>Directeur de la publication : <LegalValue value={LEGAL_PUBLISHER.publicationDirector} /></li>
        </ul>
      </LegalSection>

      <LegalSection title="Contact">
        <ul>
          <li>E-mail : <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-[color:var(--color-primary-text)] underline underline-offset-2">{CONTACT_EMAIL}</a></li>
          <li>Téléphone : <a href={`tel:${CONTACT_PHONE_E164}`} className="font-semibold text-[color:var(--color-primary-text)] underline underline-offset-2">{formatContactPhone(CONTACT_PHONE_E164)}</a></li>
        </ul>
      </LegalSection>

      <LegalSection title="Hébergement">
        <ul>
          <li>Serveur : <LegalValue value={LEGAL_PUBLISHER.hostName} /></li>
          <li>Adresse de l’hébergeur : <LegalValue value={LEGAL_PUBLISHER.hostAddress} /></li>
        </ul>
        <p>
          Les autres prestataires techniques (base de données, stockage des fichiers, envoi des e-mails,
          paiement) sont présentés dans la <a href="/confidentialite" className="font-semibold text-[color:var(--color-primary-text)] underline underline-offset-2">politique de confidentialité</a>.
        </p>
      </LegalSection>

      <LegalSection title="Propriété des contenus">
        <p>
          Le nom MyTablino, le logo et l’interface du site appartiennent à son éditeur. Les cours, devoirs
          et documents publiés dans l’espace d’une université restent la propriété de cette université ou
          de leurs auteurs. MyTablino les héberge pour leur compte et ne les réutilise pas.
        </p>
      </LegalSection>

      <LegalSection title="Signaler un contenu">
        <p>
          Un contenu vous semble illicite ou publié sans droit ? Écrivez-nous à l’adresse ci-dessus en
          indiquant l’université, le document et la raison. Nous répondons et retirons le contenu si le
          signalement est fondé.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
