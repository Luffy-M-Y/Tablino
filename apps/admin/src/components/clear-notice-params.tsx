"use client";

import { useEffect } from "react";

/**
 * Retire de l'adresse les paramètres d'un message ponctuel (succès, erreur) une fois la page affichée :
 * le message reste visible, mais une actualisation ne le réaffiche plus (demande de M-Y du 05/12).
 */
export function ClearNoticeParams({ names }: { names: readonly string[] }) {
  const key = names.join(",");
  useEffect(() => {
    // Différé d'un tour : le routeur Next synchronise l'adresse après les effets des pages au premier rendu.
    const timer = window.setTimeout(() => {
      const url = new URL(window.location.href);
      let changed = false;
      for (const name of key.split(",")) {
        if (name && url.searchParams.has(name)) {
          url.searchParams.delete(name);
          changed = true;
        }
      }
      if (!changed) return;
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [key]);
  return null;
}
