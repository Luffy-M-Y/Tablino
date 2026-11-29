import { ShieldX } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Page de refus (accès refusé, erreur de connexion) : fond sombre, carte à bordure rouge.
 * Couleurs fixes, volontairement indépendantes du thème : la page doit se lire comme un refus.
 */
export function RefusalPage({
  kicker,
  title,
  children,
  action,
}: {
  kicker?: string;
  title: string;
  children: ReactNode;
  action?: { href: string; label: string };
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0b0b10] px-4 py-10">
      <section className="w-full max-w-md rounded-xl border border-red-900 bg-[#15151c] px-6 py-8 text-center sm:px-8">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-red-700 bg-red-950">
          <ShieldX size={28} aria-hidden="true" className="text-red-400" />
        </div>
        {kicker ? <p className="mb-1.5 text-xs font-medium tracking-wider text-red-400">{kicker}</p> : null}
        <h1 className="text-2xl font-bold text-neutral-100">{title}</h1>
        <div className="mt-3 space-y-4 text-sm leading-relaxed text-neutral-400 [&_a]:font-semibold [&_a]:text-red-300 [&_a]:underline">
          {children}
        </div>
        {action ? (
          <Link
            href={action.href}
            className="mt-6 inline-flex min-h-11 items-center justify-center rounded-lg bg-red-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-red-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400"
          >
            {action.label}
          </Link>
        ) : null}
        <p className="mt-6 text-xs text-neutral-500">MyTablino</p>
      </section>
    </main>
  );
}
