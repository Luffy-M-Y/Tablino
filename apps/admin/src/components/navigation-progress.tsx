"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { shouldStartNavigationProgress } from "@/lib/navigation-progress.mjs";

// Au-delà, la barre disparaît d'elle-même (téléchargement, page qui ne change pas d'adresse).
const SAFETY_TIMEOUT_MS = 8000;

/** Fine barre en haut de page pendant le chargement d'une page ouverte par un lien. */
export function NavigationProgress() {
  const pathname = usePathname();
  const [active, setActive] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- la nouvelle adresse termine le chargement
    setActive(false);
  }, [pathname]);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (shouldStartNavigationProgress({
        href: anchor.href,
        currentHref: window.location.href,
        button: event.button,
        modified: event.metaKey || event.ctrlKey || event.shiftKey || event.altKey,
        target: anchor.target,
        download: anchor.hasAttribute("download"),
      })) {
        setActive(true);
      }
    }
    function onPageShow() {
      setActive(false);
    }
    document.addEventListener("click", onClick);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("click", onClick);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => setActive(false), SAFETY_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [active]);

  return <div aria-hidden="true" className={active ? "nav-progress nav-progress-active" : "nav-progress"} />;
}
