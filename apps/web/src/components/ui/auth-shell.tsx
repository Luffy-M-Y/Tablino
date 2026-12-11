import Image from "next/image";
import { GraduationCap } from "lucide-react";
import { Suspense, type ReactNode } from "react";
import { UniversityTag } from "@/components/layout/UniversityTag";
import { universityTagClass } from "@/components/ui/kit";

// Hors de kit.tsx : kit est importé par des composants client, AuthShell lit le serveur (sigle de l'université).
export function AuthShell({
  title,
  subtitle,
  wide = false,
  children,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="tbl-reveal mx-auto flex items-center justify-center px-4 py-4 sm:py-6">
      <div className={`w-full ${wide ? "max-w-md" : "max-w-sm"}`}>
        <p className="mb-2 flex items-center justify-center gap-2 text-base font-bold text-[color:var(--color-brand)]">
          <Image src="/icons/icon-192.png" alt="" width={32} height={32} priority className="rounded-lg" />
          MyTablino
          <Suspense fallback={null}>
            <UniversityTag className={universityTagClass} />
          </Suspense>
        </p>
        {/* Pages étudiantes seulement (demande de M-Y du 05/12) : un admin arrivé ici par erreur le voit tout de suite. */}
        <p className="mx-auto mb-3 flex w-fit items-center gap-1.5 rounded-full border border-[color:var(--color-border)] bg-[color:var(--color-surface)] px-3 py-1 text-xs font-medium text-[color:var(--color-muted-foreground)]">
          <GraduationCap size={14} aria-hidden="true" />
          Page réservée uniquement aux étudiants
        </p>
        <h1
          className={`text-center text-xl font-bold text-[color:var(--color-text)] ${
            subtitle ? "" : "mb-4"
          }`}
        >
          {title}
        </h1>
        {subtitle ? (
          <p className="mb-4 mt-1 text-center text-sm text-[color:var(--color-muted-foreground)]">
            {subtitle}
          </p>
        ) : null}
        {children}
      </div>
    </div>
  );
}
