"use client";

import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";
import type { TurnstileAction } from "@tablino/auth";

type TurnstileWidgetOptions = {
  sitekey: string;
  action: TurnstileAction;
  callback: (token: string) => void;
  "expired-callback": () => void;
  "error-callback": (code?: string) => void;
};

type TurnstileWidgetApi = {
  render: (container: HTMLElement, options: TurnstileWidgetOptions) => string;
  reset: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileWidgetApi;
  }
}

type TurnstileFieldProps = {
  action: TurnstileAction;
  onTokenChange: (token: string) => void;
  resetKey: object;
};

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js";
const CONFIG_ERROR = "La vérification anti-robot est indisponible. Réessayez plus tard.";

export function TurnstileField({
  action,
  onTokenChange,
  resetKey,
}: TurnstileFieldProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Le widget met parfois plusieurs secondes à s'afficher : message d'attente jusqu'à son apparition (demande du 04/12).
  const [widgetVisible, setWidgetVisible] = useState(false);
  const siteKey = process.env.NEXT_PUBLIC_CLOUDFLARE_TURNSTILE_SITE_KEY;

  const renderWidget = useCallback(() => {
    const container = containerRef.current;
    const turnstile = window.turnstile;
    if (!siteKey) {
      setError(CONFIG_ERROR);
      return;
    }
    if (!container || !turnstile || widgetIdRef.current !== null) return;

    try {
      widgetIdRef.current = turnstile.render(container, {
        sitekey: siteKey,
        action,
        callback: (newToken) => {
          setToken(newToken);
          onTokenChange(newToken);
          setError(null);
        },
        "expired-callback": () => {
          setToken("");
          onTokenChange("");
        },
        "error-callback": (code) => {
          // Code Cloudflare seul (ex. 110200, 600010) : aide au diagnostic, sans jeton ni donnée personnelle.
          console.warn(JSON.stringify({ event: "turnstile_error", code: typeof code === "string" ? code.slice(0, 12) : null }));
          setToken("");
          onTokenChange("");
          setError(CONFIG_ERROR);
        },
      });
    } catch {
      setError(CONFIG_ERROR);
    }
  }, [action, onTokenChange, siteKey]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      if (entries.some((entry) => entry.contentRect.height > 0)) {
        setWidgetVisible(true);
        observer.disconnect();
      }
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mise à jour voulue après un résultat d'action ou un événement externe (comportement testé à l'écran)
    if (window.turnstile) renderWidget();
  }, [renderWidget]);

  useEffect(() => {
    const widgetId = widgetIdRef.current;
    if (!widgetId || !window.turnstile) return;
    setToken("");
    onTokenChange("");
    try {
      window.turnstile.reset(widgetId);
    } catch {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- mise à jour voulue après un résultat d'action ou un événement externe (comportement testé à l'écran)
      setError(CONFIG_ERROR);
    }
  }, [onTokenChange, resetKey]);

  return (
    <div className="space-y-2">
      <Script
        src={SCRIPT_URL}
        strategy="afterInteractive"
        onReady={renderWidget}
        onLoad={renderWidget}
        onError={() => setError(CONFIG_ERROR)}
      />
      {!widgetVisible && error === null ? (
        <p role="status" className="flex items-center gap-2 text-sm text-slate-600">
          <span
            aria-hidden="true"
            className="size-4 shrink-0 rounded-full border-2 border-slate-300 border-t-slate-600 motion-safe:animate-spin"
          />
          Vérification anti-robot en cours…
        </p>
      ) : null}
      <div ref={containerRef} />
      <input type="hidden" name="turnstileToken" value={token} readOnly />
      {error !== null ? (
        <p className="text-sm text-red-700" role="status">{error}</p>
      ) : null}
    </div>
  );
}
