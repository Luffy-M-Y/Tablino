"use client";

import { gsap } from "gsap";
import { Menu, Search, X } from "lucide-react";
import Image from "next/image";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { focusRing } from "@/components/ui/kit";
import { FindUniversityLink } from "./FindUniversityLink";

const NAV_LINKS = [
  { href: "#fonctionnement", label: "Fonctionnement" },
  { href: "#etudiants", label: "Étudiants" },
  { href: "#universites", label: "Universités" },
  { href: "#offres", label: "Offres" },
  { href: "#faq", label: "FAQ" },
];

const linkClass = `vt-nav-link rounded-[var(--radius-rounded)] px-3 py-2 text-sm font-medium text-[color:var(--color-foreground)] transition-colors hover:text-[color:var(--color-primary-text)] ${focusRing}`;

// Menu mobile (accord du 03/12, skill motion-design-web) : rideau qui descend en 0,8 s
// (expo.out) et liens en cascade de 0,08 s ; fermeture plus rapide, 0,45 s, vers le haut.
function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const closingRef = useRef(false);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!open || menu === null || reducedMotion()) return;
    const tween = gsap.timeline()
      .fromTo(menu, { clipPath: "inset(0 0 100% 0)" }, { clipPath: "inset(0 0 0% 0)", duration: 0.8, ease: "expo.out" })
      .fromTo(
        menu.querySelectorAll("li"),
        { autoAlpha: 0, y: 30 },
        { autoAlpha: 1, y: 0, duration: 0.8, stagger: 0.08, ease: "expo.out", clearProps: "opacity,visibility,transform" },
        0.1,
      );
    return () => {
      tween.kill();
    };
  }, [open]);

  function closeMenu() {
    const menu = menuRef.current;
    if (menu === null || reducedMotion()) {
      setOpen(false);
      return;
    }
    if (closingRef.current) return;
    closingRef.current = true;
    gsap.to(menu, {
      clipPath: "inset(0 0 100% 0)",
      duration: 0.45,
      ease: "power2.in",
      onComplete: () => {
        closingRef.current = false;
        setOpen(false);
      },
    });
  }

  // Le menu ouvert se ferme par un toucher hors du menu, ou par Échap (demande du 05/12).
  useEffect(function () {
    if (!open) return;

    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node | null;
      if (target === null) return;
      if (menuRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      closeMenu();
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        closeMenu();
        buttonRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return function () {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <header data-mo-header className="sticky top-0 z-50 border-b border-[color:var(--color-border)] bg-white/90 backdrop-blur supports-[backdrop-filter]:bg-white/75">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <a href="#haut" className={`group flex items-center gap-2 rounded-[var(--radius-rounded)] ${focusRing}`} aria-label="MyTablino, haut de page">
          <Image
            src="/icons/icon-192.png"
            alt=""
            width={36}
            height={36}
            priority
            className="rounded-lg transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:rotate-0 motion-reduce:group-hover:scale-100"
          />
          <span className="text-lg font-bold text-[color:var(--color-brand)]">MyTablino</span>
        </a>

        <nav aria-label="Navigation principale" className="hidden lg:block">
          <ul className="flex items-center gap-1">
            {NAV_LINKS.map((link) => (
              <li key={link.href}>
                <a href={link.href} className={linkClass}>{link.label}</a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex items-center gap-2">
          <FindUniversityLink
            ariaLabel="Rechercher une université"
            className={`inline-flex h-10 w-10 items-center justify-center rounded-full border border-[color:var(--color-border)] text-[color:var(--color-foreground)] transition-colors hover:border-[color:var(--color-primary)] hover:text-[color:var(--color-primary-text)] ${focusRing}`}
          >
            <Search size={18} aria-hidden="true" />
          </FindUniversityLink>

          <div className="hidden items-center gap-2 sm:flex">
            <a
              href="#commencer"
              className={`inline-flex h-10 items-center rounded-[var(--radius-rounded)] border border-[color:var(--color-input-border)] bg-white px-4 text-sm font-semibold text-[color:var(--color-foreground)] hover:border-[color:var(--color-primary)] hover:text-[color:var(--color-primary-text)] transition-colors ${focusRing}`}
            >
              Se connecter
            </a>
            <a
              href="#commencer"
              data-mo-magnetic=""
              className={`inline-flex h-10 items-center rounded-[var(--radius-rounded)] bg-[color:var(--color-accent)] px-4 text-sm font-semibold text-[color:var(--color-on-accent)] hover:bg-[color-mix(in_srgb,var(--color-accent)_90%,black)] transition duration-200 hover:-translate-y-0.5 hover:shadow-md motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${focusRing}`}
            >
              Essayer gratuitement
            </a>
          </div>

          <button
            ref={buttonRef}
            type="button"
            onClick={() => {
              if (open) closeMenu();
              else setOpen(true);
            }}
            aria-expanded={open}
            aria-controls="menu-mobile"
            className={`inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-rounded)] text-[color:var(--color-foreground)] lg:hidden ${focusRing}`}
          >
            {open ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
            <span className="sr-only">{open ? "Fermer le menu" : "Ouvrir le menu"}</span>
          </button>
        </div>
      </div>

      {open && (
        <nav ref={menuRef} id="menu-mobile" aria-label="Navigation mobile" className="border-t border-[color:var(--color-border)] bg-white lg:hidden">
          <ul className="mx-auto max-w-6xl space-y-1 px-4 py-3 sm:px-6">
            {NAV_LINKS.map((link) => (
              <li key={link.href}>
                <a href={link.href} onClick={closeMenu} className={`block ${linkClass}`}>
                  {link.label}
                </a>
              </li>
            ))}
            <li className="grid gap-2 pt-2 sm:hidden">
              <a
                href="#commencer"
                onClick={closeMenu}
                className={`inline-flex h-11 items-center justify-center rounded-[var(--radius-rounded)] border border-[color:var(--color-input-border)] font-semibold ${focusRing}`}
              >
                Se connecter
              </a>
              <a
                href="#commencer"
                onClick={closeMenu}
                className={`inline-flex h-11 items-center justify-center rounded-[var(--radius-rounded)] bg-[color:var(--color-accent)] font-semibold text-[color:var(--color-on-accent)] ${focusRing}`}
              >
                Essayer gratuitement
              </a>
            </li>
          </ul>
        </nav>
      )}
    </header>
  );
}
