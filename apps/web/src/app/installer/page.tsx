export const instant = false;

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AuthShell } from "@/components/ui/auth-shell";
import { buildUniversityWebAppManifest } from "@/lib/pwa-install.mjs";
import { getUniversityAppIdentity } from "@/lib/queries";
import { getCurrentUniversityIdOrNull } from "@/lib/university";
import { InstallPanel } from "./install-panel";

// iPhone : le nom sous l'icône vient de apple-mobile-web-app-title (« MyTablino » dans le layout),
// remplacé ici par « MyTablino-SIGLE », comme dans le manifeste de l'université.
export async function generateMetadata(): Promise<Metadata> {
  const universityId = await getCurrentUniversityIdOrNull();
  const university = universityId === null ? null : await getUniversityAppIdentity(universityId);
  const manifest = university === null ? null : buildUniversityWebAppManifest(university);
  if (manifest === null || typeof manifest.short_name !== "string") return {};
  return { appleWebApp: { capable: true, title: manifest.short_name, statusBarStyle: "default" } };
}

// Page publique visée par le QR code de l'université : installer l'appli, puis se connecter.
export default async function InstallerPage() {
  const universityId = await getCurrentUniversityIdOrNull();
  if (universityId === null) notFound();
  const university = await getUniversityAppIdentity(universityId);
  if (university === null) notFound();

  return (
    <AuthShell title="Installer l’appli" subtitle={university.name}>
      <InstallPanel />
    </AuthShell>
  );
}
