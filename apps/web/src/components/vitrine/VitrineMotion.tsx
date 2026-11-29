"use client";

import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useLayoutEffect, useRef } from "react";

// Mouvement de la vitrine, piloté par le défilement (GSAP + ScrollTrigger).
// Le contenu reste visible sans JavaScript et si l'utilisateur réduit les
// animations : rien n'est masqué par défaut, seul ce script masque puis révèle.
// Les éléments se repèrent par des attributs data-mo posés par les composants serveur.

const EASE = "expo.out";

// Geste propre à chaque icône, joué à l'arrivée de sa carte.
const ICON_GESTURES: Record<string, gsap.TweenVars> = {
  folder: { y: -6, repeat: 1 },
  file: { rotation: -12, repeat: 1 },
  search: { x: 4, repeat: 3, duration: 0.12 },
  phone: { rotation: 10, repeat: 3, duration: 0.08 },
  camera: { scale: 1.18, repeat: 1 },
  book: { scaleX: 0.7, repeat: 1 },
  key: { rotation: -30, repeat: 1 },
};

// Styles en ligne effacés après l'entrée : les classes Tailwind (translate, scale
// au survol) reprennent la main.
const CLEAR = "opacity,transform,translate,rotate,scale";

function all(scope: ParentNode, selector: string): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>(selector));
}

// Décalage horizontal de départ : data-mo-from="left" ou "right" sur l'élément.
function fromX(_index: number, element: HTMLElement): number {
  if (element.dataset.moFrom === "left") return -60;
  if (element.dataset.moFrom === "right") return 60;
  return 0;
}

/**
 * Entrée élément par élément : chaque élément joue quand SON haut atteint 88 % de
 * l'écran (une deuxième rangée de cartes joue donc à son arrivée, pas avant), se
 * défait quand on remonte au-dessus, et rejoue au passage suivant.
 */
function reveal(targets: HTMLElement[], from: gsap.TweenVars, onShown?: (batch: HTMLElement[]) => void) {
  if (targets.length === 0) return;
  const hidden: gsap.TweenVars = { opacity: 0, x: fromX, ...from };
  gsap.set(targets, hidden);
  ScrollTrigger.batch(targets, {
    start: "top 88%",
    onEnter: (batch) => {
      const elements = batch as HTMLElement[];
      gsap.to(elements, {
        opacity: 1,
        x: 0,
        y: 0,
        scale: 1,
        duration: 0.85,
        stagger: 0.1,
        ease: EASE,
        overwrite: true,
        clearProps: CLEAR,
      });
      onShown?.(elements);
    },
    onLeaveBack: (batch) => {
      gsap.to(batch, { ...hidden, duration: 0.3, ease: "power1.out", overwrite: true });
    },
  });
}

export function VitrineMotion() {
  const progressRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const root = document.getElementById("main-content");
    if (!root) return;

    const mm = gsap.matchMedia();

    // En-tête : ombre dès que la page défile (style dans globals.css).
    const header = document.querySelector<HTMLElement>("[data-mo-header]");
    const headerTrigger = header
      ? ScrollTrigger.create({
          start: 8,
          end: "max",
          onToggle: (self) => header.toggleAttribute("data-scrolled", self.isActive),
        })
      : null;

    // « Comment ça marche » : figée sur ordinateur, les étapes s'allument au rythme du défilement.
    // Créée AVANT les autres déclencheurs : l'espace ajouté par l'épinglage décale leurs positions.
    mm.add("(min-width: 1024px) and (prefers-reduced-motion: no-preference)", () => {
      const section = root.querySelector<HTMLElement>("[data-mo='steps-section']");
      const fill = root.querySelector<HTMLElement>("[data-mo-line]");
      const steps = all(root, "[data-mo-step]");
      if (section && fill && steps.length > 0) {
        const timeline = gsap.timeline({
          scrollTrigger: { trigger: section, start: "top 64px", end: "+=120%", pin: true, scrub: 0.8 },
        });
        timeline.fromTo(fill, { scaleX: 0 }, { scaleX: 1, ease: "none", duration: steps.length }, 0);
        steps.forEach((step, index) => {
          const badge = step.querySelector<HTMLElement>("[data-mo-step-num]");
          timeline.fromTo(step, { opacity: 0.25, y: 40 }, { opacity: 1, y: 0, duration: 0.8, ease: "power2.out" }, index);
          if (badge) timeline.fromTo(badge, { scale: 0.5 }, { scale: 1, duration: 0.5, ease: "back.out(2)" }, index + 0.15);
        });
      }

      // Classeur : légère inclinaison qui suit la souris.
      const tilt = root.querySelector<HTMLElement>("[data-mo-tilt]");
      if (!tilt) return;
      gsap.set(tilt, { transformPerspective: 900 });
      const rotateX = gsap.quickTo(tilt, "rotationX", { duration: 0.6, ease: "power3.out" });
      const rotateY = gsap.quickTo(tilt, "rotationY", { duration: 0.6, ease: "power3.out" });
      const onMove = (event: PointerEvent) => {
        const box = tilt.getBoundingClientRect();
        rotateY(((event.clientX - box.left) / box.width - 0.5) * 8);
        rotateX(-((event.clientY - box.top) / box.height - 0.5) * 8);
      };
      const onLeave = () => {
        rotateX(0);
        rotateY(0);
      };
      tilt.addEventListener("pointermove", onMove);
      tilt.addEventListener("pointerleave", onLeave);
      return () => {
        tilt.removeEventListener("pointermove", onMove);
        tilt.removeEventListener("pointerleave", onLeave);
      };
    });

    // Sans épinglage (téléphone, tablette) : les étapes entrent une à une.
    mm.add("(max-width: 1023px) and (prefers-reduced-motion: no-preference)", () => {
      reveal(all(root, "[data-mo-step]"), { y: 40 });
    });

    mm.add("(prefers-reduced-motion: no-preference)", () => {
      // Barre de lecture, liée au défilement de toute la page.
      if (progressRef.current) {
        gsap.fromTo(
          progressRef.current,
          { scaleX: 0 },
          { scaleX: 1, ease: "none", scrollTrigger: { start: 0, end: "max", scrub: 0.3 } },
        );
      }

      // Accueil : le classeur glisse moins vite que la page.
      const binder = root.querySelector<HTMLElement>("[data-mo-binder]");
      if (binder) {
        gsap.to(binder, {
          yPercent: -12,
          ease: "none",
          scrollTrigger: { trigger: binder, start: "top 60%", end: "bottom top", scrub: 0.6 },
        });
      }

      // Classeur : jamais immobile. Trois mouvements lents de périodes différentes
      // (montée, dérive latérale, pivot) qui se croisent en un zigzag continu.
      const tilt = root.querySelector<HTMLElement>("[data-mo-tilt]");
      if (tilt) {
        gsap.to(tilt, { y: -14, duration: 2.6, ease: "sine.inOut", yoyo: true, repeat: -1 });
        gsap.to(tilt, { x: 10, duration: 3.7, ease: "sine.inOut", yoyo: true, repeat: -1, delay: 0.4 });
        gsap.fromTo(tilt, { rotation: 0.8 }, { rotation: -1.4, duration: 4.3, ease: "sine.inOut", yoyo: true, repeat: -1 });

        // Fiches : un « curseur » passe de fiche en fiche, en boucle, après leur arrivée (CSS).
        const files = all(tilt, ".vt-file");
        if (files.length > 0) {
          const scan = gsap.timeline({ repeat: -1, repeatDelay: 0.8, delay: 2.4 });
          files.forEach((file, index) => {
            scan.to(
              file,
              {
                x: 10,
                boxShadow: "0 12px 24px -16px rgb(15 42 94 / 45%)",
                duration: 0.45,
                ease: "power2.out",
                yoyo: true,
                repeat: 1,
                repeatDelay: 0.5,
              },
              index * 1.1,
            );
          });
        }
      }

      // Titres de section : montée courte à l'entrée.
      for (const head of all(root, "[data-mo='section-head']")) {
        reveal(Array.from(head.children) as HTMLElement[], { y: 28 });
      }

      // Cartes de fonctionnalités : chaque carte à son arrivée, puis geste de son icône.
      reveal(all(root, "[data-mo='features'] > li"), { y: 40, scale: 0.96 }, (cards) => {
        cards.forEach((card, index) => {
          const icon = card.querySelector<HTMLElement>("[data-mo-icon]");
          const gesture = icon ? ICON_GESTURES[icon.dataset.moIcon ?? ""] : undefined;
          if (icon && gesture) {
            gsap.to(icon, {
              duration: 0.18,
              yoyo: true,
              ease: "power2.inOut",
              delay: 0.45 + index * 0.1,
              overwrite: true,
              clearProps: CLEAR,
              ...gesture,
            });
          }
        });
      });

      // Offres : les cartes arrivent de leur côté (data-mo-from).
      reveal(all(root, "[data-mo='offers'] > li"), {});

      // Commencer : fond quadrillé en parallaxe, cartes qui montent.
      const start = root.querySelector<HTMLElement>("[data-mo='start']");
      if (start) {
        const grid = start.querySelector<HTMLElement>("[data-mo-bg]");
        if (grid) {
          gsap.fromTo(
            grid,
            { yPercent: -8 },
            { yPercent: 8, ease: "none", scrollTrigger: { trigger: start, start: "top bottom", end: "bottom top", scrub: true } },
          );
        }
        reveal(all(start, "[data-mo-start-card]"), { y: 48 });
      }

      // Pied de page : colonnes en cascade.
      const footer = document.querySelector<HTMLElement>("[data-mo='footer']");
      if (footer) reveal(all(footer, "[data-mo-col]"), { y: 24 });

      // FAQ : la réponse se déplie en douceur (la fermeture reste immédiate).
      const onToggle = (event: Event) => {
        const details = event.currentTarget as HTMLDetailsElement;
        const answer = details.querySelector<HTMLElement>("[data-mo-answer]");
        if (details.open && answer) {
          gsap.fromTo(
            answer,
            { height: 0, opacity: 0, overflow: "hidden" },
            { height: "auto", opacity: 1, duration: 0.45, ease: EASE, clearProps: "height,opacity,overflow" },
          );
        }
      };
      const faqItems = all(root, "[data-mo='faq'] details");
      faqItems.forEach((item) => item.addEventListener("toggle", onToggle));
      return () => faqItems.forEach((item) => item.removeEventListener("toggle", onToggle));
    });

    // Positions recalculées une fois les polices chargées (hauteurs définitives).
    let cancelled = false;
    document.fonts?.ready.then(() => {
      if (!cancelled) ScrollTrigger.refresh();
    });

    return () => {
      cancelled = true;
      headerTrigger?.kill();
      header?.removeAttribute("data-scrolled");
      mm.revert();
    };
  }, []);

  return (
    <div
      ref={progressRef}
      aria-hidden="true"
      // transform et non la classe scale-x-0 : Tailwind 4 utilise la propriété « scale », que GSAP ne remplace pas.
      style={{ transform: "scaleX(0)" }}
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-0.5 origin-left bg-[color:var(--color-accent)] motion-reduce:hidden"
    />
  );
}
