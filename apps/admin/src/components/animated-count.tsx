"use client";

import { useEffect, useState } from "react";

/** Durée du défilement des chiffres (jeton « entrée » du skill motion-design-web). */
const COUNT_DURATION_MS = 800;

/**
 * Nombre qui défile de 0 à sa valeur à l'affichage. Le serveur rend la valeur finale :
 * elle reste lisible sans JavaScript et si l'utilisateur réduit les animations.
 */
export function AnimatedCount({ value }: { value: number }) {
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    if (value <= 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let startedAt: number | null = null;
    const step = (now: number) => {
      if (startedAt === null) startedAt = now;
      const progress = Math.min(1, (now - startedAt) / COUNT_DURATION_MS);
      // power3.out : arrive vite, se pose doucement.
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(value * eased));
      if (progress < 1) frame = window.requestAnimationFrame(step);
    };
    frame = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(frame);
      setDisplay(value);
    };
  }, [value]);

  return <>{display.toLocaleString("fr-FR")}</>;
}
