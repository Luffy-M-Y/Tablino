"use client";

import { CircleCheck, Download, EllipsisVertical, LogIn, Share, SquarePlus, UserPlus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { authCardClass, mutedClass, primaryButtonClass, secondaryButtonClass } from "@/components/ui/kit";
import { detectInstallPlatform } from "@/lib/pwa-install.mjs";

// Événement Chrome (Android, ordinateur) : non typé par TypeScript.
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const STANDALONE_QUERY = "(display-mode: standalone)";

function subscribeStandalone(onChange: () => void) {
  const query = window.matchMedia(STANDALONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function readStandalone() {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || window.matchMedia(STANDALONE_QUERY).matches;
}

function subscribeNothing() {
  return () => {};
}

function readPlatform() {
  return detectInstallPlatform({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints });
}

const stepClass = "flex items-start gap-3 text-sm text-[color:var(--color-text)]";
const stepNumberClass =
  "flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[color:var(--color-primary)] text-xs font-bold text-white";

export function InstallPanel() {
  const standalone = useSyncExternalStore(subscribeStandalone, readStandalone, () => false);
  const platform = useSyncExternalStore(subscribeNothing, readPlatform, () => null);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallEvent(null);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function install() {
    if (installEvent === null) return;
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    setInstallEvent(null);
    if (choice.outcome === "accepted") setInstalled(true);
  }

  let content;
  if (standalone || installed) {
    content = (
      <div role="status" className="flex items-start gap-3 text-sm text-[color:var(--color-text)]">
        <CircleCheck size={22} aria-hidden="true" className="shrink-0 text-[color:var(--color-primary)]" />
        <p>L&rsquo;appli est install&eacute;e. Vous la retrouvez parmi les applis de votre appareil.</p>
      </div>
    );
  } else if (installEvent !== null) {
    content = (
      <>
        <p className={`mb-4 text-sm ${mutedClass}`}>
          Ajoutez la plateforme de votre universit&eacute; &agrave; votre &eacute;cran d&rsquo;accueil, comme une appli.
        </p>
        <button type="button" onClick={install} className={`${primaryButtonClass} inline-flex items-center justify-center gap-2`}>
          <Download size={18} aria-hidden="true" />
          Installer l&rsquo;appli
        </button>
      </>
    );
  } else if (platform === "ios") {
    content = (
      <ol className="space-y-4" aria-label="Installer sur iPhone ou iPad">
        <li className={stepClass}>
          <span className={stepNumberClass}>1</span>
          <span>
            Touchez le bouton Partager <Share size={16} aria-hidden="true" className="inline align-text-bottom" /> de votre navigateur.
          </span>
        </li>
        <li className={stepClass}>
          <span className={stepNumberClass}>2</span>
          <span>
            Choisissez &laquo;&nbsp;Sur l&rsquo;&eacute;cran d&rsquo;accueil&nbsp;&raquo; <SquarePlus size={16} aria-hidden="true" className="inline align-text-bottom" />.
          </span>
        </li>
        <li className={stepClass}>
          <span className={stepNumberClass}>3</span>
          <span>Touchez &laquo;&nbsp;Ajouter&nbsp;&raquo;. L&rsquo;appli appara&icirc;t sur votre &eacute;cran d&rsquo;accueil.</span>
        </li>
      </ol>
    );
  } else if (platform !== null) {
    content = (
      <ol className="space-y-4" aria-label="Installer depuis le menu du navigateur">
        <li className={stepClass}>
          <span className={stepNumberClass}>1</span>
          <span>
            Ouvrez le menu du navigateur <EllipsisVertical size={16} aria-hidden="true" className="inline align-text-bottom" />.
          </span>
        </li>
        <li className={stepClass}>
          <span className={stepNumberClass}>2</span>
          <span>
            Choisissez &laquo;&nbsp;Installer l&rsquo;appli&nbsp;&raquo; ou &laquo;&nbsp;Ajouter &agrave; l&rsquo;&eacute;cran d&rsquo;accueil&nbsp;&raquo;.
          </span>
        </li>
      </ol>
    );
  } else {
    content = <p className={`text-sm ${mutedClass}`} aria-busy="true">Chargement&hellip;</p>;
  }

  return (
    <div className={authCardClass}>
      {content}
      <div className="mt-6 grid grid-cols-1 gap-3 border-t border-[color:var(--color-border)] pt-5">
        <Link href="/connexion" className={secondaryButtonClass}>
          <LogIn size={18} aria-hidden="true" />
          Se connecter
        </Link>
        <Link href="/inscription" className={secondaryButtonClass}>
          <UserPlus size={18} aria-hidden="true" />
          Cr&eacute;er un compte
        </Link>
      </div>
    </div>
  );
}
