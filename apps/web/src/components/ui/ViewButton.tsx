"use client";

import { useRef, useState } from "react";
import { Eye, EyeOff, LoaderCircle } from "lucide-react";
import { secondaryButtonClass } from "@/components/ui/kit";

type Props = {
  /** Route d'affichage contrôlée (« /fichiers/<id>/voir »). */
  href: string;
  /** Titre affiché, pour le nom accessible du bouton. */
  title: string;
  /** Type du fichier, connu du serveur : sert à ouvrir le blob dans le bon lecteur. */
  contentType: "application/pdf" | "image/jpeg" | "image/png";
};

type ViewState = "idle" | "loading" | "error" | "too_large";

/** Le lien blob: reste valable 10 minutes (rechargement de l'onglet ouvert). */
const BLOB_URL_LIFETIME_MS = 10 * 60 * 1000;

/** Lecture abandonnée après 60 s (réseau coupé, extension qui retient la réponse). */
const FETCH_TIMEOUT_MS = 60 * 1000;

/**
 * Ouvre un PDF ou une image dans un nouvel onglet, sans téléchargement (accord du 03/12) :
 * la page lit le fichier par la route contrôlée, puis l'ouvre en blob:, adresse que les
 * gestionnaires de téléchargement (IDM) ne prennent pas.
 */
export function ViewButton({ href, title, contentType }: Props) {
  const [state, setState] = useState<ViewState>("idle");
  const busyRef = useRef(false);

  async function handleClick() {
    if (busyRef.current) return;
    busyRef.current = true;
    // Onglet ouvert pendant le clic, sinon le bloqueur de fenêtres le refuse après l'attente.
    // Le lien avec la page est gardé (pas de opener = null) : Chromium partitionne les blob:
    // et un onglet détaché ne peut plus les charger. Le contenu ouvert est notre fichier.
    const tab = window.open("", "_blank");
    if (tab) {
      tab.document.title = title;
      tab.document.body.textContent = "Ouverture du fichier…";
    }
    setState("loading");
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(href, { cache: "no-store", credentials: "same-origin", signal: controller.signal });
      if (response.status === 413) {
        tab?.close();
        setState("too_large");
        return;
      }
      if (!response.ok) throw new Error("view_unavailable");
      const bytes = await response.arrayBuffer();
      const objectUrl = URL.createObjectURL(new Blob([bytes], { type: contentType }));
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), BLOB_URL_LIFETIME_MS);
      if (tab === null) {
        // Fenêtre refusée par le navigateur : ouverture dans l'onglet courant.
        window.location.assign(objectUrl);
      } else if (!tab.closed) {
        tab.location.href = objectUrl;
      }
      setState("idle");
    } catch {
      tab?.close();
      setState("error");
    } finally {
      window.clearTimeout(timer);
      busyRef.current = false;
    }
  }

  const loading = state === "loading";
  const failed = state === "error" || state === "too_large";
  const message =
    state === "too_large"
      ? "Fichier trop lourd pour l'aperçu (50 Mo au plus). Télécharge-le."
      : state === "error"
        ? "Aperçu impossible. Réessaie ou télécharge le fichier."
        : "";

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-busy={loading}
      aria-label={loading ? `Ouverture de ${title}…` : `Voir ${title}`}
      title={failed ? message : loading ? "Ouverture…" : "Voir"}
      className={`${secondaryButtonClass} !w-11 !px-0 inline-flex shrink-0 items-center justify-center ${failed ? "!border-[color:var(--color-destructive-text)] text-[color:var(--color-destructive-text)]" : ""}`}
    >
      {loading ? (
        <LoaderCircle size={20} aria-hidden="true" className="motion-safe:animate-spin" />
      ) : failed ? (
        <EyeOff size={20} aria-hidden="true" />
      ) : (
        <Eye size={20} aria-hidden="true" />
      )}
      <span className="sr-only" role="status" aria-live="polite">
        {message}
      </span>
    </button>
  );
}
