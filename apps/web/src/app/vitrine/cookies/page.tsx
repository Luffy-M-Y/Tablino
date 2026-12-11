export const instant = false;

import type { Metadata } from "next";
import { LegalPage, LegalSection } from "@/components/vitrine/LegalPage";

export const metadata: Metadata = { title: "Cookies — MyTablino" };

const COOKIES = [
  { use: "Session : vous garder connecté", duration: "jusqu’à la déconnexion, 30 jours au plus" },
  { use: "Connexion avec Google : protéger l’aller-retour", duration: "15 minutes" },
  { use: "Vérification de l’adresse e-mail", duration: "30 minutes" },
  { use: "Mot de passe oublié", duration: "30 minutes au plus" },
  { use: "Paiement de l’offre Pro : retrouver la transaction au retour", duration: "30 minutes" },
  { use: "Double authentification des administrateurs (étape en cours)", duration: "5 minutes" },
  { use: "Invitation d’un administrateur", duration: "9 minutes" },
];

export default async function CookiesPage() {
  return (
    <LegalPage title="Cookies" intro="MyTablino n’utilise que des cookies nécessaires au fonctionnement du service.">
      <LegalSection title="Ce que nous utilisons">
        <p>
          Un cookie est un petit fichier enregistré par votre navigateur. Les nôtres servent seulement à vous
          connecter et à sécuriser vos actions :
        </p>
        <div className="overflow-x-auto">
          <table className="mt-2 w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[color:var(--color-border)]">
                <th scope="col" className="py-2 pr-4 font-semibold">Usage</th>
                <th scope="col" className="py-2 font-semibold">Durée</th>
              </tr>
            </thead>
            <tbody>
              {COOKIES.map((cookie) => (
                <tr key={cookie.use} className="border-b border-[color:var(--color-border)] align-top">
                  <td className="py-2 pr-4">{cookie.use}</td>
                  <td className="py-2">{cookie.duration}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          La vérification anti-robot de Cloudflare (Turnstile) peut aussi lire ou enregistrer des
          informations techniques, pour distinguer un humain d’un robot. L’espace administrateur garde dans
          votre navigateur une préférence d’affichage du menu.
        </p>
      </LegalSection>

      <LegalSection title="Ce que nous n’utilisons pas">
        <p>
          Aucun cookie de publicité, aucune mesure d’audience, aucun réseau social, aucun pistage d’un site à
          l’autre. C’est pourquoi le site n’affiche pas de bandeau de consentement.
        </p>
      </LegalSection>

      <LegalSection title="Les supprimer">
        <p>
          Vous pouvez supprimer les cookies dans les réglages de votre navigateur. Vous serez alors
          déconnecté et devrez vous reconnecter.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
