import type { Metadata } from "next";
import localFont from "next/font/local";
import { Suspense } from "react";
import "./globals.css";
import { TenantGate } from "@/components/layout/TenantGate";
import { NavigationProgress } from "@/components/navigation-progress";
import { UniversityTag } from "@/components/layout/UniversityTag";

const jakarta = localFont({
  src: "../fonts/plus-jakarta-sans-latin-wght-normal.woff2",
  weight: "200 800",
  display: "swap",
  variable: "--font-jakarta",
});

export const metadata: Metadata = {
  title: "MyTablino — Archive universitaire",
  description: "Consultez et téléchargez vos cours et devoirs universitaires.",
  icons: {
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    title: "MyTablino",
    statusBarStyle: "default",
  },
};

// Écran d'ouverture animé de l'appli installée (demande de M-Y du 03/12) : seulement en mode
// appli, une fois par lancement. Il prend le relais de l'écran blanc d'Android (même fond).
const APP_LAUNCH_SPLASH =
  'try{if((window.matchMedia("(display-mode: standalone)").matches||navigator.standalone===true)&&!sessionStorage.getItem("tablino-splash")){sessionStorage.setItem("tablino-splash","1");document.documentElement.classList.add("app-launch")}}catch(e){}';

const INSTALL_PROMPT_CAPTURE =
  'window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__tablinoInstallPrompt=e;window.dispatchEvent(new Event("tablino-install-ready"))});';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // Des extensions (ex. lanceurs d'applis Chrome) posent des attributs sur <html> avant React.
    // suppressHydrationWarning ne vaut que pour les attributs de cette balise, pas pour ses enfants.
    <html lang="fr" className={`h-full antialiased ${jakarta.variable}`} suppressHydrationWarning>
      {/* Manifeste écrit ici, pas dans metadata : Next 16 diffuse les métadonnées d'une page
          dynamique dans <body>, où Chrome ignore le lien et ne propose pas l'installation. */}
      <head>
        <link rel="manifest" href="/manifest.webmanifest" />
      </head>
      <body className="min-h-full flex flex-col bg-[color:var(--color-page-background)] text-[color:var(--color-text)]">
        {/* Chrome envoie « beforeinstallprompt » une seule fois, parfois avant React : l'événement
            est gardé dès le chargement pour le bouton « Installer l'appli » de /installer. */}
        <script dangerouslySetInnerHTML={{ __html: INSTALL_PROMPT_CAPTURE }} />
        <script dangerouslySetInnerHTML={{ __html: APP_LAUNCH_SPLASH }} />
        <div className="app-launch-splash" aria-hidden="true">
          <div className="app-splash-panel">
            <div className="app-splash-content">
              <div className="app-splash-stage">
                <span className="app-splash-ring" />
                {/* eslint-disable-next-line @next/next/no-img-element -- icône locale, affichée avant React */}
                <img src="/icons/icon-512.png" alt="" width={132} height={132} />
              </div>
              <div className="app-splash-title">
                <p className="app-splash-word">
                  <span>My</span>
                  <span>Tablino</span>
                </p>
                {/* Sigle de l'université de l'hôte (demande du 04/12), diffusé juste après l'écran. */}
                <Suspense fallback={null}>
                  <UniversityTag className="app-splash-tag" />
                </Suspense>
              </div>
              <span className="app-splash-bar" />
            </div>
          </div>
        </div>
        <Suspense fallback={null}>
          <NavigationProgress />
        </Suspense>
        <Suspense
          fallback={
            <main
              id="main-content"
              aria-busy="true"
              className="flex flex-1 items-center justify-center px-4 py-16"
            >
              <p className="sr-only">Chargement…</p>
            </main>
          }
        >
          <TenantGate>{children}</TenantGate>
        </Suspense>
      </body>
    </html>
  );
}
