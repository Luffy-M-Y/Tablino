"use client";

import { Check, Copy, Download, LoaderCircle, QrCode } from "lucide-react";
import { useState } from "react";
import { AdminCard, adminPrimaryButtonClass, adminSecondaryButtonClass } from "@/components/admin-ui";

type StudentAccessCardProps = {
  universityName: string;
  url: string;
  qr: { size: number; path: string };
};

const PNG_WIDTH = 1200;
const PNG_QR_SIZE = 900;
const PNG_MARGIN = 150;
const PNG_FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

/** Coupe un texte en lignes qui tiennent dans la largeur donnée. */
function wrapText(context: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line.length === 0 ? word : `${line} ${word}`;
    if (context.measureText(next).width > maxWidth && line.length > 0) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line.length > 0) lines.push(line);
  return lines;
}

/** Affiche à imprimer : nom de l'université, QR code, consigne et lien. Dessinée dans le navigateur. */
function drawPoster({ universityName, url, qr }: StudentAccessCardProps): HTMLCanvasElement | null {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (context === null) return null;

  context.font = `bold 56px ${PNG_FONT}`;
  const titleLines = wrapText(context, universityName, PNG_WIDTH - 2 * PNG_MARGIN);
  const titleHeight = titleLines.length * 70;
  const height = 120 + titleHeight + 60 + PNG_QR_SIZE + 60 + 60 + 50 + 120;
  canvas.width = PNG_WIDTH;
  canvas.height = height;

  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, PNG_WIDTH, height);
  context.fillStyle = "#0f172a";
  context.textAlign = "center";
  context.textBaseline = "top";

  let y = 120;
  context.font = `bold 56px ${PNG_FONT}`;
  for (const line of titleLines) {
    context.fillText(line, PNG_WIDTH / 2, y);
    y += 70;
  }
  y += 60;

  const scale = PNG_QR_SIZE / qr.size;
  context.save();
  context.translate((PNG_WIDTH - PNG_QR_SIZE) / 2, y);
  context.scale(scale, scale);
  context.fillStyle = "#000000";
  context.fill(new Path2D(qr.path));
  context.restore();
  y += PNG_QR_SIZE + 60;

  context.fillStyle = "#0f172a";
  context.font = `bold 44px ${PNG_FONT}`;
  context.fillText("Scannez pour installer l’appli", PNG_WIDTH / 2, y);
  y += 60;
  context.fillStyle = "#475569";
  context.font = `32px ${PNG_FONT}`;
  context.fillText(url, PNG_WIDTH / 2, y);
  return canvas;
}

export function StudentAccessCard(props: StudentAccessCardProps) {
  const { universityName, url, qr } = props;
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [download, setDownload] = useState<"idle" | "working" | "done">("idle");

  async function copyLink() {
    setError(null);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Copie impossible. Sélectionnez le lien et copiez-le.");
    }
  }

  async function downloadPng() {
    if (download === "working") return;
    setError(null);
    setDownload("working");
    // Laisse le navigateur afficher l'état « Téléchargement… » avant le dessin.
    await new Promise((resolve) => window.requestAnimationFrame(() => resolve(null)));
    const canvas = drawPoster(props);
    const blob = canvas === null
      ? null
      : await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (blob === null) {
      setDownload("idle");
      setError("Téléchargement impossible dans ce navigateur.");
      return;
    }
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = "qr-acces-etudiants.png";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    // Durée minimale de l'animation : le dessin est presque instantané.
    window.setTimeout(() => setDownload("done"), 600);
    window.setTimeout(() => setDownload("idle"), 2600);
  }

  return (
    <AdminCard className="mb-6" aria-labelledby="student-access-heading">
      <div className="flex flex-col gap-6 md:flex-row md:items-center">
        <svg
          role="img"
          aria-label={`QR code de la plateforme étudiante de ${universityName}`}
          viewBox={`0 0 ${qr.size} ${qr.size}`}
          shapeRendering="crispEdges"
          className="mx-auto h-48 w-48 shrink-0 rounded-[var(--radius-rounded)] border border-[color:var(--color-border)] bg-white md:mx-0"
        >
          <rect width={qr.size} height={qr.size} fill="#ffffff" />
          <path d={qr.path} fill="#000000" />
        </svg>
        <div className="min-w-0 flex-1 space-y-3">
          <h2 id="student-access-heading" className="flex items-center gap-2 text-lg font-semibold text-[color:var(--color-text)]">
            <QrCode size={20} aria-hidden="true" className="text-[color:var(--admin-icon-color)]" />
            Accès étudiants
          </h2>
          <p className="text-sm text-[color:var(--color-muted-foreground)]">
            Vos étudiants scannent ce QR code ou ouvrent ce lien pour installer l’appli de votre université,
            puis se connecter ou créer leur compte.
          </p>
          <p className="break-all rounded-[var(--radius-rounded)] bg-[color:var(--color-page-background)] px-3 py-2 font-mono text-sm text-[color:var(--color-text)]">
            {url}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={copyLink} className={adminSecondaryButtonClass}>
              {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
              {copied ? "Lien copié" : "Copier le lien"}
            </button>
            <button
              type="button"
              onClick={() => { void downloadPng(); }}
              aria-busy={download === "working"}
              className={`${adminPrimaryButtonClass} ${download === "working" ? "cursor-progress" : ""}`}
            >
              {download === "working" ? (
                <LoaderCircle size={16} aria-hidden="true" className="motion-safe:animate-spin" />
              ) : download === "done" ? (
                <Check size={16} aria-hidden="true" />
              ) : (
                <Download size={16} aria-hidden="true" />
              )}
              {download === "working" ? "Téléchargement…" : download === "done" ? "QR téléchargé" : "Télécharger le QR (PNG)"}
            </button>
          </div>
          <p role="status" aria-live="polite" className="sr-only">
            {copied ? "Lien copié" : download === "working" ? "Téléchargement du QR en cours" : download === "done" ? "QR téléchargé" : ""}
          </p>
          {error ? <p role="alert" className="text-sm font-medium text-red-700">{error}</p> : null}
        </div>
      </div>
    </AdminCard>
  );
}
