import type { Metadata } from "next";
import localFont from "next/font/local";
import { Suspense } from "react";
import "./globals.css";
import { TenantGate } from "@/components/layout/TenantGate";

const jakarta = localFont({
  src: "../fonts/plus-jakarta-sans-latin-wght-normal.woff2",
  weight: "200 800",
  display: "swap",
  variable: "--font-jakarta",
});

export const metadata: Metadata = {
  title: "MyTablino — Archive universitaire",
  description: "Consultez et téléchargez vos cours et devoirs universitaires.",
  manifest: "/manifest.webmanifest",
  icons: {
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    title: "MyTablino",
    statusBarStyle: "default",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // Des extensions (ex. lanceurs d'applis Chrome) posent des attributs sur <html> avant React.
    // suppressHydrationWarning ne vaut que pour les attributs de cette balise, pas pour ses enfants.
    <html lang="fr" className={`h-full antialiased ${jakarta.variable}`} suppressHydrationWarning>
      <body className="min-h-full flex flex-col bg-[color:var(--color-page-background)] text-[color:var(--color-text)]">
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
