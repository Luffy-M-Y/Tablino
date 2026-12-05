export const instant = false;

import {
  BookOpen,
  Camera,
  FileText,
  FolderTree,
  KeyRound,
  Search,
  Smartphone,
  type LucideIcon,
} from "lucide-react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { focusRing } from "@/components/ui/kit";
import { listActiveUniversitiesForVitrine, listUniversityLogoVersions } from "@tablino/db";
import { BinderHero } from "@/components/vitrine/BinderHero";
import { FindUniversityLink } from "@/components/vitrine/FindUniversityLink";
import { SiteFooter } from "@/components/vitrine/SiteFooter";
import { SiteHeader } from "@/components/vitrine/SiteHeader";
import { UniversityFinder, type FinderEntry } from "@/components/vitrine/UniversityFinder";
import { VitrineMotion } from "@/components/vitrine/VitrineMotion";
import {
  buildAdminSignupUrl,
  buildUniversityAdminLoginUrl,
  buildUniversityStudentUrl,
  isRootSiteHost,
} from "@/lib/root-site.mjs";
import { parseUniversityHostSlugMap } from "@/lib/university-host.mjs";

const accentLinkClass = `inline-flex min-h-12 items-center justify-center py-2 text-center leading-snug rounded-[var(--radius-rounded)] bg-[color:var(--color-accent)] px-6 font-semibold text-[color:var(--color-on-accent)] hover:bg-[color-mix(in_srgb,var(--color-accent)_90%,black)] transition duration-200 hover:-translate-y-0.5 hover:shadow-lg motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${focusRing}`;
const outlineLinkClass = `inline-flex h-12 items-center justify-center rounded-[var(--radius-rounded)] border border-[color:var(--color-input-border)] bg-white px-6 font-semibold text-[color:var(--color-foreground)] hover:border-[color:var(--color-primary)] transition duration-200 hover:-translate-y-0.5 hover:shadow-lg motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${focusRing}`;
const cardHoverClass = "transition duration-300 hover:-translate-y-1 hover:border-[color:var(--color-primary)] hover:shadow-[0_18px_40px_-20px_rgb(15_42_94/40%)] motion-reduce:transition-none motion-reduce:hover:translate-y-0";

function Section({
  id,
  title,
  intro,
  children,
  tone = "light",
  motion,
}: {
  id: string;
  title: string;
  intro?: string;
  children: ReactNode;
  tone?: "light" | "white";
  motion?: string;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-titre`}
      data-mo={motion}
      // overflow-x-clip : les cartes qui arrivent de côté ne créent pas de défilement horizontal.
      className={`scroll-mt-20 overflow-x-clip ${tone === "white" ? "bg-white" : "bg-[color:var(--color-surface)]"} ${
        // Section figée sur ordinateur : elle occupe tout l'écran sous l'en-tête.
        motion === "steps-section" ? "lg:flex lg:min-h-[calc(100svh-4rem)] lg:items-center" : ""
      }`}
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <div data-mo="section-head">
          <h2 id={`${id}-titre`} className="max-w-2xl text-2xl font-bold tracking-tight text-[color:var(--color-brand)] sm:text-3xl">
            {title}
          </h2>
          {intro && <p className="mt-3 max-w-2xl text-[color:var(--color-muted-foreground)]">{intro}</p>}
        </div>
        <div className="mt-10">{children}</div>
      </div>
    </section>
  );
}

// Démarrage de la vitrine, avant React (accord du 03/12, skill motion-design-web) :
// « vt-js » masque l'accueil jusqu'à son entrée animée (GSAP) ; intro à la première visite
// de la session (écran d'ouverture du layout, html.app-launch). Animations réduites : rien.
const VITRINE_BOOT =
  'try{var d=document.documentElement;if(!window.matchMedia("(prefers-reduced-motion: reduce)").matches){d.classList.add("vt-js");if(!sessionStorage.getItem("tablino-vitrine-intro")){sessionStorage.setItem("tablino-vitrine-intro","1");window.__vtIntroAt=performance.now();d.classList.add("app-launch")}}}catch(e){}';

function Feature({
  icon: Icon,
  gesture,
  title,
  children,
}: {
  icon: LucideIcon;
  gesture: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <li className={`group flex gap-4 rounded-[var(--radius-rounded)] border border-[color:var(--color-border)] bg-white p-5 ${cardHoverClass}`}>
      <span data-mo-icon={gesture} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-rounded)] bg-[color:var(--color-brand)] text-white transition duration-300 group-hover:-rotate-6 group-hover:scale-110 group-hover:bg-[color:var(--color-accent)] group-hover:text-[color:var(--color-on-accent)] motion-reduce:transition-none motion-reduce:group-hover:rotate-0 motion-reduce:group-hover:scale-100">
        <Icon size={20} aria-hidden="true" />
      </span>
      <span>
        <span className="block font-semibold text-[color:var(--color-foreground)]">{title}</span>
        <span className="mt-1 block text-sm text-[color:var(--color-muted-foreground)]">{children}</span>
      </span>
    </li>
  );
}

const STEPS = [
  {
    title: "L’université crée son espace",
    text: "Elle s’inscrit, choisit son acronyme et accepte les conditions de publication. Son adresse MyTablino est alors créée.",
  },
  {
    title: "Elle publie ses cours et devoirs",
    text: "Envoi d’un fichier ou scan depuis un téléphone, rangé par filière, niveau, année et matière.",
  },
  {
    title: "Les étudiants retrouvent tout",
    text: "Ils créent leur compte, avec un code d’accès si l’université est privée, puis consultent leurs documents.",
  },
];

const OFFERS = [
  {
    name: "Essai gratuit",
    text: "30 jours avec les mêmes droits que Pro, téléchargement compris, une seule fois par compte.",
    status: "Disponible après l’inscription",
    highlighted: true,
  },
  {
    name: "Pro",
    text: "Accès aux cours et aux devoirs de votre université, téléchargement compris.",
    status: "Bientôt disponible",
    highlighted: false,
  },
];

const FAQ = [
  {
    question: "Mon université n’apparaît pas dans la recherche. Que faire ?",
    answer: "Seules les universités qui ont accepté les conditions de publication apparaissent. Parlez-en à l’administration de votre université : elle peut créer son compte MyTablino.",
  },
  {
    question: "Qu’est-ce qu’un code d’accès ?",
    answer: "Une université privée remet un code à ses étudiants pour l’inscription. Une université publique n’en demande pas : un compte étudiant suffit.",
  },
  {
    question: "Les étudiants peuvent-ils déposer des documents ?",
    answer: "Non. Seule l’administration de l’université publie les cours et les devoirs.",
  },
  {
    question: "Comment fonctionne l’essai gratuit ?",
    answer: "Après l’inscription, vous pouvez activer 30 jours d’essai avec les droits Pro. L’essai ne s’utilise qu’une fois.",
  },
];

export default async function VitrinePage() {
  // Vitrine servie sur le domaine racine seul, jamais sur l'hôte d'une université.
  const host = (await headers()).get("host");
  if (!isRootSiteHost(host, process.env.ROOT_DOMAIN)) notFound();

  const signupUrl = buildAdminSignupUrl({
    adminRootDomain: process.env.ADMIN_ROOT_DOMAIN,
    secure: process.env.NODE_ENV === "production",
  });

  // Liste publique des universités actives, filtrée dans le navigateur.
  // Même liste, deux destinations : connexion étudiante et connexion admin.
  let finderEntries: FinderEntry[] | null;
  let adminFinderEntries: FinderEntry[] | null;
  try {
    const slugMap = parseUniversityHostSlugMap(process.env.UNIVERSITY_HOST_SLUG_MAP);
    const secure = process.env.NODE_ENV === "production";
    const universities = await listActiveUniversitiesForVitrine();
    // Logo facultatif : version = date de mise à jour (cache de longue durée).
    let logoVersions = new Map<string, Date>();
    try {
      logoVersions = await listUniversityLogoVersions(universities.map((university) => university.id));
    } catch {
      logoVersions = new Map();
    }
    const logoUrlOf = (university: { id: string; slug: string }) => {
      const version = logoVersions.get(university.id);
      return version ? `/api/logo-universite/${encodeURIComponent(university.slug)}?v=${version.getTime()}` : null;
    };
    finderEntries = universities.flatMap((university) => {
      const url = buildUniversityStudentUrl({ slug: university.slug, rootDomain: process.env.ROOT_DOMAIN, slugMap, secure });
      return url ? [{ name: university.name, acronym: university.acronym, locality: university.locality, url, logoUrl: logoUrlOf(university) }] : [];
    });
    adminFinderEntries = universities.flatMap((university) => {
      const url = buildUniversityAdminLoginUrl({ slug: university.slug, adminRootDomain: process.env.ADMIN_ROOT_DOMAIN, secure });
      return url ? [{ name: university.name, acronym: university.acronym, locality: university.locality, url, logoUrl: logoUrlOf(university) }] : [];
    });
  } catch {
    finderEntries = null;
    adminFinderEntries = null;
  }

  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: VITRINE_BOOT }} />
      <SiteHeader />
      <main id="main-content" className="flex-1">
        <section id="haut" aria-labelledby="hero-titre" className="overflow-hidden bg-white">
          <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-2">
            <div>
              <h1
                id="hero-titre"
                data-mo-hero="title"
                className="text-3xl font-extrabold leading-tight tracking-tight text-[color:var(--color-brand)] sm:text-4xl xl:text-5xl"
              >
                Les cours et devoirs de votre universit&eacute;, rang&eacute;s et toujours &agrave; port&eacute;e de main.
              </h1>
              <p data-mo-hero="text" className="mt-5 max-w-xl text-lg text-[color:var(--color-muted-foreground)]">
                MyTablino classe les documents par fili&egrave;re, niveau, ann&eacute;e et mati&egrave;re. Les &eacute;tudiants
                les retrouvent en quelques secondes, sur t&eacute;l&eacute;phone ou sur ordinateur.
              </p>
              <div data-mo-hero="actions" className="mt-8 flex flex-col gap-3 sm:flex-row">
                <a href="#commencer" data-mo-magnetic="" className={accentLinkClass}>Essayer gratuitement</a>
                <FindUniversityLink magnetic className={`gap-2 ${outlineLinkClass}`}>
                  <Search size={18} aria-hidden="true" />
                  Trouver mon universit&eacute;
                </FindUniversityLink>
              </div>
            </div>
            <BinderHero />
          </div>
        </section>

        <Section
          id="fonctionnement"
          title="Comment ça marche"
          intro="Trois étapes, de l’université à l’étudiant."
          motion="steps-section"
        >
          {/* Fil de progression : rempli au défilement sur ordinateur (VitrineMotion), plein sinon. */}
          <div aria-hidden="true" className="mb-6 hidden h-1 overflow-hidden rounded-full bg-[color:var(--color-border)] lg:block">
            <div data-mo-line className="h-full origin-left rounded-full bg-[color:var(--color-accent)]" />
          </div>
          <ol className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {STEPS.map((step, index) => (
              // Deux niveaux : GSAP anime le li (transform), la carte garde son flottement CSS.
              <li key={step.title} data-mo-step>
                <div
                  className={`vt-float group h-full rounded-[var(--radius-rounded)] border border-[color:var(--color-border)] bg-white p-6 ${cardHoverClass}`}
                  style={{ ["--vt-i" as string]: index }}
                >
                <span data-mo-step-num className="flex h-9 w-9 transition-transform duration-300 group-hover:scale-110 motion-reduce:transition-none motion-reduce:group-hover:scale-100 items-center justify-center rounded-full bg-[color:var(--color-accent)] font-bold text-[color:var(--color-on-accent)]">
                  {index + 1}
                </span>
                <h3 className="mt-4 font-semibold text-[color:var(--color-foreground)]">{step.title}</h3>
                <p className="mt-2 text-sm text-[color:var(--color-muted-foreground)]">{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </Section>

        <Section
          id="etudiants"
          tone="white"
          title="Pour les étudiants"
          intro="Fini les photocopies perdues et les fichiers éparpillés : tout est au même endroit."
        >
          <ul data-mo="features" className="grid grid-cols-1 gap-8 md:grid-cols-2">
            <Feature icon={FolderTree} gesture="folder" title="Un classement clair">
              Chaque document est rang&eacute; dans sa fili&egrave;re, son niveau, son ann&eacute;e et sa mati&egrave;re.
            </Feature>
            <Feature icon={FileText} gesture="file" title="Des devoirs avec leur échéance">
              Chaque devoir affiche sa date de remise, ou indique qu&rsquo;il est expir&eacute;.
            </Feature>
            <Feature icon={Search} gesture="search" title="Une recherche rapide">
              Retrouvez un cours ou un devoir par son titre, sa fili&egrave;re ou sa mati&egrave;re.
            </Feature>
            <Feature icon={Smartphone} gesture="phone" title="Sur téléphone et ordinateur">
              MyTablino s&rsquo;utilise depuis un navigateur, sans logiciel &agrave; installer.
            </Feature>
          </ul>
        </Section>

        <Section
          id="universites"
          title="Pour les universités"
          intro="Un espace d’administration pour publier et organiser, à votre adresse."
        >
          <ul data-mo="features" className="grid grid-cols-1 gap-8 md:grid-cols-2">
            <Feature icon={Camera} gesture="camera" title="Le scan depuis un téléphone">
              Photographiez plusieurs pages : MyTablino les assemble en un PDF dont le texte est reconnu.
            </Feature>
            <Feature icon={FolderTree} gesture="folder" title="Votre structure, à votre image">
              Fili&egrave;res, cycles, niveaux, ann&eacute;es acad&eacute;miques et mati&egrave;res se cr&eacute;ent depuis l&rsquo;administration.
            </Feature>
            <Feature icon={BookOpen} gesture="book" title="Brouillons et publication">
              Pr&eacute;parez vos documents en brouillon, publiez-les quand ils sont pr&ecirc;ts.
            </Feature>
            <Feature icon={KeyRound} gesture="key" title="Accès privé ou public">
              Universit&eacute; priv&eacute;e : vous remettez des codes d&rsquo;acc&egrave;s. Universit&eacute; publique : un compte &eacute;tudiant suffit.
            </Feature>
          </ul>
        </Section>

        <Section id="offres" tone="white" title="Offres étudiantes" intro="Commencez par 30 jours d’essai.">
          <ul data-mo="offers" className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {OFFERS.map((offer, index) => (
              <li key={offer.name} data-mo-from={index % 2 === 0 ? "left" : "right"}>
                <div
                style={{ ["--vt-i" as string]: index }}
                className={`vt-float flex h-full flex-col rounded-[var(--radius-rounded)] border p-6 ${cardHoverClass} ${
                  offer.highlighted
                    ? "border-[color:var(--color-accent)] bg-orange-50/60"
                    : "border-[color:var(--color-border)] bg-white"
                }`}
              >
                <h3 className="text-lg font-bold text-[color:var(--color-foreground)]">{offer.name}</h3>
                <p className="mt-2 flex-1 text-sm text-[color:var(--color-muted-foreground)]">{offer.text}</p>
                <p className="mt-4 text-sm font-semibold text-[color:var(--color-brand)]">{offer.status}</p>
                </div>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="faq" title="Questions fréquentes">
          <div data-mo="faq" className="max-w-3xl divide-y divide-[color:var(--color-border)] rounded-[var(--radius-rounded)] border border-[color:var(--color-border)] bg-white">
            {FAQ.map((item) => (
              <details key={item.question} className="group p-5">
                <summary className={`cursor-pointer list-none rounded font-semibold text-[color:var(--color-foreground)] ${focusRing}`}>
                  <span className="flex items-center justify-between gap-4">
                    {item.question}
                    <span aria-hidden="true" className="text-xl text-[color:var(--color-primary)] transition-transform group-open:rotate-45 motion-reduce:transition-none">+</span>
                  </span>
                </summary>
                <p data-mo-answer className="mt-3 text-sm text-[color:var(--color-muted-foreground)]">{item.answer}</p>
              </details>
            ))}
          </div>
        </Section>

        <section
          id="commencer"
          aria-labelledby="commencer-titre"
          data-mo="start"
          className="relative scroll-mt-20 overflow-hidden bg-[color:var(--color-brand)]"
        >
          {/* Quadrillage discret, en parallaxe au défilement. */}
          <div aria-hidden="true" data-mo-bg className="vt-grid pointer-events-none absolute -inset-y-24 inset-x-0" />
          <div className="relative mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
            <h2 id="commencer-titre" className="text-2xl font-bold text-white sm:text-3xl">Commencer avec MyTablino</h2>
            <div className="mt-10 grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
              <div data-mo-start-card className="rounded-[var(--radius-rounded)] bg-white p-6">
                <h3 className="text-lg font-bold text-[color:var(--color-foreground)]">Je suis &eacute;tudiant</h3>
                <p className="mb-4 mt-1 text-sm text-[color:var(--color-muted-foreground)]">
                  Tapez le nom ou l&rsquo;acronyme de votre universit&eacute;, puis connectez-vous ou cr&eacute;ez votre compte.
                </p>
                {finderEntries === null ? (
                  <p role="alert" className="text-sm text-[color:var(--color-muted-foreground)]">Recherche temporairement indisponible.</p>
                ) : (
                  <UniversityFinder universities={finderEntries} />
                )}
              </div>
              <div data-mo-start-card className="rounded-[var(--radius-rounded)] bg-white p-6">
                <h3 className="text-lg font-bold text-[color:var(--color-foreground)]">Je repr&eacute;sente une universit&eacute;</h3>
                <p className="mb-4 mt-1 text-sm text-[color:var(--color-muted-foreground)]">
                  Votre universit&eacute; est d&eacute;j&agrave; sur MyTablino ? Retrouvez-la pour acc&eacute;der &agrave; la connexion de son administration.
                </p>
                {adminFinderEntries === null ? (
                  <p role="alert" className="text-sm text-[color:var(--color-muted-foreground)]">Recherche temporairement indisponible.</p>
                ) : (
                  <UniversityFinder
                    universities={adminFinderEntries}
                    inputId="recherche-universite-admin"
                    linkHint="accéder à la connexion de l’administration"
                  />
                )}
                <div className="my-6 flex items-center gap-3 text-sm text-[color:var(--color-muted-foreground)]">
                  <span aria-hidden="true" className="h-px flex-1 bg-[color:var(--color-border)]" />
                  Pas encore de compte ?
                  <span aria-hidden="true" className="h-px flex-1 bg-[color:var(--color-border)]" />
                </div>
                {signupUrl ? (
                  <a href={signupUrl} className={`w-full ${accentLinkClass}`}>Cr&eacute;er un compte &Eacute;tablissement</a>
                ) : (
                  <p className="text-sm text-[color:var(--color-muted-foreground)]">Inscription des universit&eacute;s bient&ocirc;t disponible.</p>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter signupUrl={signupUrl} />
      <VitrineMotion />
    </>
  );
}
