"use client";

import { CircleCheck, Download, EllipsisVertical, ExternalLink, Info, LogIn, Share, SquarePlus, UserPlus } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { authCardClass, mutedClass, primaryButtonClass, secondaryButtonClass } from "@/components/ui/kit";
import {
  buildChromeIntentUrl,
  detectInstallBrowser,
  detectInstallPlatform,
  shortcutPermissionBrowserName,
  shouldOfferChrome,
} from "@/lib/pwa-install.mjs";

// Événement Chrome (Android, ordinateur) : non typé par TypeScript.
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

/** Événement gardé par le script du layout racine, s'il est arrivé avant React. */
type WindowWithInstallPrompt = Window & { __tablinoInstallPrompt?: BeforeInstallPromptEvent | null };

/** Chrome et Edge : liste des applis liées installées (non typée par TypeScript). */
type NavigatorWithRelatedApps = Navigator & {
  getInstalledRelatedApps?: () => Promise<Array<{ platform?: unknown }>>;
};

/** Délai après lequel, sans bouton ni réponse, l'appli est peut-être déjà installée. */
const NO_BUTTON_HINT_DELAY_MS = 4000;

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

function readPageUrl() {
  return window.location.origin + window.location.pathname;
}

function readBrowser() {
  return detectInstallBrowser({ userAgent: navigator.userAgent, isBrave: "brave" in navigator });
}

const stepClass = "flex items-start gap-3 text-sm text-[color:var(--color-text)]";
const stepNumberClass =
  "flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[color:var(--color-primary)] text-xs font-bold text-white";

const SHORTCUT_HELP_SEEN_KEY = "tablino-shortcut-help-seen";

function readShortcutHelpSeen() {
  try {
    return window.sessionStorage.getItem(SHORTCUT_HELP_SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function InstallPanel() {
  const standalone = useSyncExternalStore(subscribeStandalone, readStandalone, () => false);
  const platform = useSyncExternalStore(subscribeNothing, readPlatform, () => null);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const browser = useSyncExternalStore(subscribeNothing, readBrowser, () => null);
  const [installed, setInstalled] = useState(false);
  // Étape d'aide affichée avant l'installation sur Android hors Chrome (accord du 03/12).
  const [showShortcutHelp, setShowShortcutHelp] = useState(false);
  // Vrai après une première demande d'installation dans ces navigateurs.
  const [shortcutPrompted, setShortcutPrompted] = useState(false);
  // Après la demande : la page ne peut pas savoir si le téléphone a créé le raccourci
  // (Brave et Edge répondent « accepté » même sans l'autorisation, mesuré à l'écran le
  // 03/12) ; l'utilisateur vérifie son écran d'accueil et confirme.
  // « retry » : la page a été quittée après la demande (Edge ouvre les paramètres quand
  // l'autorisation manque) ; au retour, « Réessayer l'installation » (demande de M-Y, 03/12).
  const [shortcutStep, setShortcutStep] = useState<"none" | "verify" | "retry" | "confirmed">("none");
  const hiddenSincePromptRef = useRef(false);
  // Appli déjà installée, confirmé par le navigateur (accord du 03/12).
  const [alreadyInstalled, setAlreadyInstalled] = useState(false);
  // Vrai 4 s après l'ouverture : sans bouton, message prudent (accord du 03/12).
  const [waitedForButton, setWaitedForButton] = useState(false);
  // Une demande d'installation déjà montrée : le bouton absent ne dit plus rien.
  const [promptShown, setPromptShown] = useState(false);
  // Aide déjà lue dans cette session (après un rechargement) : bouton « Réessayer… ».
  const helpSeen = useSyncExternalStore(subscribeNothing, readShortcutHelpSeen, () => false);
  const pageUrl = useSyncExternalStore(subscribeNothing, readPageUrl, () => null);
  // Android hors Chrome : proposer de rouvrir la page dans Chrome (accord du 03/12).
  const chromeIntentUrl =
    !standalone && platform !== null && browser !== null && shouldOfferChrome(platform, browser)
      ? buildChromeIntentUrl(pageUrl)
      : null;
  const shortcutBrowserName = platform === null || browser === null ? null : shortcutPermissionBrowserName(platform, browser);
  // Ces navigateurs annoncent « installée » même quand le téléphone a bloqué le raccourci
  // (Edge, 03/12) : le message n'est affiché que pour les autres ou en mode appli.
  const showInstalled = standalone || (installed && shortcutBrowserName === null);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }
    const store = window as WindowWithInstallPrompt;
    const readCaptured = () => {
      if (store.__tablinoInstallPrompt) setInstallEvent(store.__tablinoInstallPrompt);
    };
    const onInstalled = () => {
      store.__tablinoInstallPrompt = null;
      setInstalled(true);
      setInstallEvent(null);
    };
    // Déjà arrivé avant l'hydratation, ou arrivera plus tard : les deux cas sont lus.
    readCaptured();
    window.addEventListener("tablino-install-ready", readCaptured);
    window.addEventListener("appinstalled", onInstalled);
    // Seuls Chrome et Edge répondent ; ailleurs, ou en cas d'erreur, rien n'est affirmé.
    let active = true;
    const related = navigator as NavigatorWithRelatedApps;
    if (typeof related.getInstalledRelatedApps === "function") {
      related.getInstalledRelatedApps().then(
        (apps) => {
          if (active && Array.isArray(apps) && apps.some((app) => app?.platform === "webapp")) {
            setAlreadyInstalled(true);
          }
        },
        () => {},
      );
    }
    const hintTimer = window.setTimeout(() => setWaitedForButton(true), NO_BUTTON_HINT_DELAY_MS);
    return () => {
      active = false;
      window.clearTimeout(hintTimer);
      window.removeEventListener("tablino-install-ready", readCaptured);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  // Après une demande : page cachée puis revenue → étape « Réessayer l'installation ».
  useEffect(() => {
    if (shortcutStep !== "verify") return;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenSincePromptRef.current = true;
      } else if (hiddenSincePromptRef.current) {
        setShortcutStep("retry");
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [shortcutStep]);

  function requestInstall() {
    // Brave, Edge, Samsung Internet, Opera sur Android ajoutent un raccourci : certains
    // téléphones (Xiaomi…) le bloquent sans prévenir tant que l'autorisation est refusée.
    if (shortcutBrowserName !== null && !readShortcutHelpSeen()) {
      setShowShortcutHelp(true);
      return;
    }
    void install();
  }

  async function install() {
    if (installEvent === null) {
      // Événement déjà utilisé : la page rechargée en reçoit un nouveau du navigateur.
      // L'aide déjà lue n'est pas remontrée après le rechargement.
      try {
        window.sessionStorage.setItem(SHORTCUT_HELP_SEEN_KEY, "1");
      } catch {
        // Stockage refusé : l'aide sera simplement réaffichée.
      }
      window.location.reload();
      return;
    }
    hiddenSincePromptRef.current = false;
    setPromptShown(true);
    const onPromptVisibility = () => {
      if (document.visibilityState === "hidden") hiddenSincePromptRef.current = true;
    };
    document.addEventListener("visibilitychange", onPromptVisibility);
    let choice: { outcome: "accepted" | "dismissed" };
    try {
      await installEvent.prompt();
      choice = await installEvent.userChoice;
    } finally {
      document.removeEventListener("visibilitychange", onPromptVisibility);
    }
    // Un événement ne sert qu'une fois : Chrome en renverra un autre s'il le faut.
    (window as WindowWithInstallPrompt).__tablinoInstallPrompt = null;
    setInstallEvent(null);
    if (choice.outcome === "accepted") setInstalled(true);
    if (shortcutBrowserName !== null) {
      setShortcutPrompted(true);
      setShowShortcutHelp(false);
      if (choice.outcome !== "accepted") {
        setShortcutStep("none");
        setShowShortcutHelp(true);
      } else if (hiddenSincePromptRef.current && document.visibilityState === "visible") {
        // Déjà parti vers les paramètres et revenu pendant la demande.
        setShortcutStep("retry");
      } else {
        setShortcutStep("verify");
      }
    }
  }

  let content;
  if (shortcutStep === "confirmed" && shortcutBrowserName !== null && !standalone) {
    content = (
      <p role="status" className="flex items-start gap-3 text-sm font-semibold text-[color:var(--color-text)]">
        <CircleCheck size={22} aria-hidden="true" className="shrink-0 text-green-700" />
        L&rsquo;appli est en cours d&rsquo;installation. Vous la trouverez parmi les applis de votre appareil une fois install&eacute;e.
      </p>
    );
  } else if (shortcutStep === "retry" && shortcutBrowserName !== null && !standalone) {
    content = (
      <div role="region" aria-labelledby="shortcut-retry-title">
        <p id="shortcut-retry-title" className="mb-3 flex items-start gap-2 text-sm font-semibold text-[color:var(--color-text)]">
          <Info size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-[color:var(--color-primary)]" />
          Autorisation activ&eacute;e&nbsp;?
        </p>
        <p className="mb-4 rounded-[var(--radius-rounded)] bg-[color:var(--color-page-background)] px-3 py-2 text-sm text-[color:var(--color-text)]">
          Param&egrave;tres &rsaquo; Applis &rsaquo; {shortcutBrowserName} &rsaquo; Autorisations &rsaquo; Autres autorisations &rsaquo;
          Raccourcis sur l&rsquo;&eacute;cran d&rsquo;accueil
        </p>
        <div className="grid grid-cols-1 gap-3">
          <button type="button" onClick={() => { void install(); }} className={`${primaryButtonClass} inline-flex items-center justify-center gap-2`}>
            <Download size={18} aria-hidden="true" />
            R&eacute;essayer l&rsquo;installation
          </button>
          <button type="button" onClick={() => setShortcutStep("confirmed")} className={secondaryButtonClass}>
            L&rsquo;ic&ocirc;ne est d&eacute;j&agrave; sur mon &eacute;cran d&rsquo;accueil
          </button>
        </div>
      </div>
    );
  } else if (shortcutStep === "verify" && shortcutBrowserName !== null && !standalone) {
    content = (
      <div role="region" aria-labelledby="shortcut-verify-title">
        <p id="shortcut-verify-title" className="mb-3 flex items-start gap-2 text-sm font-semibold text-[color:var(--color-text)]">
          <Info size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-[color:var(--color-primary)]" />
          V&eacute;rifiez votre &eacute;cran d&rsquo;accueil
        </p>
        <p className="mb-4 text-sm text-[color:var(--color-text)]">
          L&rsquo;ic&ocirc;ne MyTablino y appara&icirc;t-elle&nbsp;?
        </p>
        <div className="grid grid-cols-1 gap-3">
          <button type="button" onClick={() => setShortcutStep("confirmed")} className={`${primaryButtonClass} inline-flex items-center justify-center gap-2`}>
            <CircleCheck size={18} aria-hidden="true" />
            Oui, elle y est
          </button>
          <button
            type="button"
            onClick={() => { setShortcutStep("none"); setShowShortcutHelp(true); }}
            className={secondaryButtonClass}
          >
            Non, elle n&rsquo;y est pas
          </button>
        </div>
      </div>
    );
  } else if (showInstalled) {
    content = (
      <div role="status" className="flex items-start gap-3 text-sm text-[color:var(--color-text)]">
        <CircleCheck size={22} aria-hidden="true" className="shrink-0 text-[color:var(--color-primary)]" />
        {/* Ouverte dans l'appli : elle est bien installée. Sinon l'installation vient d'être
            lancée et Chrome la termine en arrière-plan (demande de M-Y, 03/12). */}
        <p>
          {standalone
            ? "L’appli est installée."
            : "L’appli est en cours d’installation. Vous la trouverez parmi les applis de votre appareil une fois installée."}
        </p>
      </div>
    );
  } else if (alreadyInstalled && !standalone && installEvent === null) {
    content = (
      <div role="status" className="flex items-start gap-3 text-sm text-[color:var(--color-text)]">
        <CircleCheck size={22} aria-hidden="true" className="shrink-0 text-[color:var(--color-primary)]" />
        <p>L&rsquo;appli est d&eacute;j&agrave; install&eacute;e sur cet appareil. Ouvrez-la depuis vos applis.</p>
      </div>
    );
  } else if (showShortcutHelp && shortcutBrowserName !== null) {
    content = (
      <div role="region" aria-labelledby="shortcut-help-title">
        <p id="shortcut-help-title" className="mb-3 flex items-start gap-2 text-sm font-semibold text-[color:var(--color-text)]">
          <Info size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-[color:var(--color-primary)]" />
          {shortcutPrompted ? "Autorisez les raccourcis, puis réessayez" : "Avant d’installer"}
        </p>
        <p className="mb-3 text-sm text-[color:var(--color-text)]">
          Sur certains t&eacute;l&eacute;phones (Xiaomi, Redmi, Poco&hellip;), autorisez d&rsquo;abord les raccourcis&nbsp;:
        </p>
        <p className="mb-4 rounded-[var(--radius-rounded)] bg-[color:var(--color-page-background)] px-3 py-2 text-sm text-[color:var(--color-text)]">
          Param&egrave;tres &rsaquo; Applis &rsaquo; {shortcutBrowserName} &rsaquo; Autorisations &rsaquo; Autres autorisations &rsaquo;
          Raccourcis sur l&rsquo;&eacute;cran d&rsquo;accueil
        </p>
        <div className="grid grid-cols-1 gap-3">
          <button type="button" onClick={() => { void install(); }} className={`${primaryButtonClass} inline-flex items-center justify-center gap-2`}>
            <Download size={18} aria-hidden="true" />
            {shortcutPrompted || helpSeen ? "C’est fait, réessayer l’installation" : "C’est fait, installer"}
          </button>
          <button type="button" onClick={() => setShowShortcutHelp(false)} className={secondaryButtonClass}>
            Annuler
          </button>
        </div>
      </div>
    );
  } else if (installEvent !== null) {
    content = (
      <>
        <p className={`mb-4 text-sm ${mutedClass}`}>
          Ajoutez la plateforme de votre universit&eacute; &agrave; votre &eacute;cran d&rsquo;accueil, comme une appli.
        </p>
        <button type="button" onClick={requestInstall} className={`${primaryButtonClass} inline-flex items-center justify-center gap-2`}>
          <Download size={18} aria-hidden="true" />
          {helpSeen && shortcutBrowserName !== null ? "Réessayer l’installation" : "Installer l’appli"}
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
  } else if (platform === "other" && browser === "firefox") {
    // Firefox sur ordinateur ne sait pas installer d'appli web.
    content = (
      <p className="flex items-start gap-3 text-sm text-[color:var(--color-text)]">
        <Info size={20} aria-hidden="true" className="shrink-0 text-[color:var(--color-primary)]" />
        <span>Ouvrez ce lien dans Chrome, Edge ou Brave pour installer l&rsquo;appli.</span>
      </p>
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

  // Sans bouton au bout de 4 s, alors que le navigateur sait en afficher un : l'appli est
  // peut-être déjà installée. Les instructions du menu restent affichées dessous.
  const showNoButtonHint =
    waitedForButton &&
    !standalone &&
    !alreadyInstalled &&
    !installed &&
    !promptShown &&
    installEvent === null &&
    shortcutStep === "none" &&
    !showShortcutHelp &&
    platform !== null &&
    platform !== "ios" &&
    typeof window !== "undefined" &&
    "onbeforeinstallprompt" in window;

  return (
    <div className={authCardClass}>
      {chromeIntentUrl !== null ? (
        <div className="mb-5 border-b border-[color:var(--color-border)] pb-5">
          <p className="mb-3 text-sm text-[color:var(--color-text)]">
            Pour une installation compl&egrave;te, comme une vraie appli, utilisez Chrome.
          </p>
          <a href={chromeIntentUrl} className={`${primaryButtonClass} !h-auto min-h-11 py-2 inline-flex items-center justify-center gap-2 text-center leading-snug`}>
            <ExternalLink size={18} aria-hidden="true" />
            Ouvrir dans Chrome (recommand&eacute;)
          </a>
        </div>
      ) : null}
      {showNoButtonHint ? (
        <p role="status" className="mb-4 flex items-start gap-2 text-sm text-[color:var(--color-text)]">
          <Info size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-[color:var(--color-primary)]" />
          <span>
            Pas de bouton&nbsp;? L&rsquo;appli est peut-&ecirc;tre d&eacute;j&agrave; install&eacute;e. Cherchez &laquo;&nbsp;MyTablino&nbsp;&raquo; parmi vos applis.
          </span>
        </p>
      ) : null}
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
