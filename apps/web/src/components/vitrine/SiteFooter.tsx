import { Mail, Phone } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { focusRing } from "@/components/ui/kit";
import {
  CONTACT_EMAIL,
  CONTACT_PHONE_E164,
  buildContactEmailHref,
  buildContactPhoneHref,
  formatContactPhone,
} from "@/lib/site-contact.mjs";
import { LEGAL_PAGES } from "@/lib/site-legal.mjs";

const linkClass = `rounded text-sm text-[color:var(--color-on-band-muted)] hover:text-[color:var(--color-on-band)] transition-colors focus-visible:outline-[color:var(--color-ring-on-band)] ${focusRing}`;

export function SiteFooter({ signupUrl }: { signupUrl: string | null }) {
  const phoneLabel = formatContactPhone(CONTACT_PHONE_E164);
  const phoneHref = buildContactPhoneHref(CONTACT_PHONE_E164);
  const emailHref = buildContactEmailHref(CONTACT_EMAIL);

  return (
    <footer data-mo="footer" className="bg-[color:var(--color-brand)] text-[color:var(--color-on-band)]">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 sm:grid-cols-2 lg:grid-cols-4">
        <div data-mo-col>
          <p className="flex items-center gap-2 text-lg font-bold">
            <Image src="/icons/icon-192.png" alt="" width={32} height={32} className="rounded-lg ring-1 ring-white/20" />
            MyTablino
          </p>
          <p className="mt-2 max-w-xs text-sm text-[color:var(--color-on-band-muted)]">
            L&rsquo;archive num&eacute;rique des cours et devoirs de votre universit&eacute;.
          </p>
        </div>
        <nav data-mo-col aria-label="Liens du pied de page">
          <p className="text-sm font-semibold">D&eacute;couvrir</p>
          <ul className="mt-3 space-y-2">
            <li><Link href="/#fonctionnement" className={linkClass}>Fonctionnement</Link></li>
            <li><Link href="/#etudiants" className={linkClass}>Pour les &eacute;tudiants</Link></li>
            <li><Link href="/#universites" className={linkClass}>Pour les universit&eacute;s</Link></li>
            <li><Link href="/#offres" className={linkClass}>Offres</Link></li>
            <li><Link href="/#faq" className={linkClass}>Questions fr&eacute;quentes</Link></li>
          </ul>
        </nav>
        <div data-mo-col>
          <p className="text-sm font-semibold">Commencer</p>
          <ul className="mt-3 space-y-2">
            <li><Link href="/#commencer" className={linkClass}>Trouver mon universit&eacute;</Link></li>
            {signupUrl && (
              <li><a href={signupUrl} className={linkClass}>Cr&eacute;er le compte de mon universit&eacute;</a></li>
            )}
          </ul>
        </div>
        <div data-mo-col>
          <p className="text-sm font-semibold">Contact</p>
          <ul className="mt-3 space-y-2">
            {phoneLabel && phoneHref && (
              <li>
                <a href={phoneHref} className={`inline-flex items-center gap-2 ${linkClass}`}>
                  <Phone size={16} aria-hidden="true" />
                  {phoneLabel}
                </a>
              </li>
            )}
            {emailHref && (
              <li>
                <a href={emailHref} className={`inline-flex items-center gap-2 break-all ${linkClass}`}>
                  <Mail size={16} aria-hidden="true" className="shrink-0" />
                  {CONTACT_EMAIL}
                </a>
              </li>
            )}
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="text-xs text-[color:var(--color-on-band-muted)]">&copy; MyTablino</p>
          <nav aria-label="Informations légales">
            <ul className="flex flex-wrap gap-x-4">
              {LEGAL_PAGES.map((page) => (
                <li key={page.path}>
                  <a href={page.path} className={`inline-block py-2 ${linkClass}`}>{page.label}</a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>
    </footer>
  );
}
