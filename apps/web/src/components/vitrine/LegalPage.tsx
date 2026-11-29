import Image from "next/image";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { BackButton } from "@/components/ui/BackButton";
import { focusRing } from "@/components/ui/kit";
import { SiteFooter } from "@/components/vitrine/SiteFooter";
import { buildAdminSignupUrl, isRootSiteHost } from "@/lib/root-site.mjs";
import { LEGAL_PLACEHOLDER } from "@/lib/site-legal.mjs";

/** Date de la dernière révision des textes légaux. */
export const LEGAL_UPDATED_AT = "29 novembre 2026";

/** Valeur de l'éditeur, ou « à compléter » bien visible tant qu'elle manque. */
export function LegalValue({ value }: { value: string | null }) {
  if (value) return <>{value}</>;
  return (
    <span className="rounded bg-[color:var(--color-accent)]/15 px-1.5 py-0.5 font-semibold text-[color:var(--color-foreground)]">
      {LEGAL_PLACEHOLDER}
    </span>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="text-xl font-bold text-[color:var(--color-brand)]">{title}</h2>
      <div className="mt-3 space-y-3 leading-relaxed text-[color:var(--color-foreground)] [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1.5">
        {children}
      </div>
    </section>
  );
}

/** Page légale du domaine racine : en-tête simple, texte, pied de page de la vitrine. */
export async function LegalPage({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  // Comme la vitrine : domaine racine seul, jamais sur l'hôte d'une université.
  const host = (await headers()).get("host");
  if (!isRootSiteHost(host, process.env.ROOT_DOMAIN)) notFound();

  const signupUrl = buildAdminSignupUrl({
    adminRootDomain: process.env.ADMIN_ROOT_DOMAIN,
    secure: process.env.NODE_ENV === "production",
  });

  return (
    <>
      <header className="sticky top-0 z-50 border-b border-[color:var(--color-border)] bg-white/90 backdrop-blur supports-[backdrop-filter]:bg-white/75">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className={`flex items-center gap-2 rounded-[var(--radius-rounded)] ${focusRing}`} aria-label="MyTablino, accueil">
            <Image src="/icons/icon-192.png" alt="" width={36} height={36} priority className="rounded-lg" />
            <span className="text-lg font-bold text-[color:var(--color-brand)]">MyTablino</span>
          </Link>
          <BackButton href="/">Retour à l&rsquo;accueil</BackButton>
        </div>
      </header>
      <main id="main-content" className="flex-1 bg-white">
        <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
          <h1 className="text-3xl font-bold tracking-tight text-[color:var(--color-brand)] sm:text-4xl">{title}</h1>
          <p className="mt-3 text-[color:var(--color-muted-foreground)]">{intro}</p>
          <p className="mt-2 text-sm text-[color:var(--color-muted-foreground)]">Dernière mise à jour : {LEGAL_UPDATED_AT}.</p>
          {children}
          <p className="mt-12 border-t border-[color:var(--color-border)] pt-6 text-sm text-[color:var(--color-muted-foreground)]">
            Ce texte présente les règles appliquées par MyTablino. Il ne constitue pas un avis juridique.
          </p>
        </article>
      </main>
      <SiteFooter signupUrl={signupUrl} />
    </>
  );
}
