"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink, FileText, LoaderCircle, RotateCw } from "lucide-react";
import { buildPdfFromImages, type ScanPdfMode } from "./build-pdf-from-images";
import { buildScanFileName, defaultScanRotation, nextScanRotation, type ScanRotation } from "@/lib/scan-pages.mjs";
import { adminAccentButtonClass, adminSecondaryButtonClass } from "@/components/admin-ui";

type ScanPage = {
  id: number;
  file: File;
  url: string;
  mode: ScanPdfMode;
  rotation: ScanRotation;
};

// Photo en paysage redressée en portrait (demande du 05/12) ; image illisible : laissée telle quelle, le PDF signalera l'erreur.
async function readDefaultRotation(file: File): Promise<ScanRotation> {
  try {
    const bitmap = await createImageBitmap(file);
    const rotation = defaultScanRotation(bitmap.width, bitmap.height);
    bitmap.close();
    return rotation;
  } catch {
    return 0;
  }
}

const MAX_PAGES = 20;

export function ScanPages({ onPdfChange }: { onPdfChange?: (file: File | null) => void }) {
  const [pages, setPages] = useState<ScanPage[]>([]);
  const [ignoredFiles, setIgnoredFiles] = useState(false);
  const [defaultMode, setDefaultMode] = useState<ScanPdfMode>("text");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [isBuilding, setIsBuilding] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [progressPercent, setProgressPercent] = useState<number | null>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(0);
  const pagesRef = useRef<ScanPage[]>([]);
  const pdfUrlRef = useRef<string | null>(null);

  function replacePages(nextPages: ScanPage[]) {
    if (pdfUrlRef.current) URL.revokeObjectURL(pdfUrlRef.current);
    pdfUrlRef.current = null;
    setPdfFile(null);
    onPdfChange?.(null);
    setPdfUrl(null);
    setPdfError(null);
    pagesRef.current = nextPages;
    setPages(nextPages);
  }

  function handlePageModeChange(id: number, nextMode: ScanPdfMode) {
    const page = pagesRef.current.find((item) => item.id === id);
    if (!page || page.mode === nextMode) return;

    replacePages(pagesRef.current.map((item) => item.id === id ? { ...item, mode: nextMode } : item));
  }

  function handleModeChange(nextMode: ScanPdfMode) {
    if (pagesRef.current.length <= 1) {
      setDefaultMode(nextMode);
      replacePages(pagesRef.current.map((page) => ({ ...page, mode: nextMode })));
      return;
    }

    if (nextMode === defaultMode) return;
    setDefaultMode(nextMode);
    replacePages(pagesRef.current.map((page) => ({ ...page, mode: nextMode })));
  }

  function rotatePage(id: number) {
    replacePages(pagesRef.current.map((item) => item.id === id ? { ...item, rotation: nextScanRotation(item.rotation) } : item));
  }

  async function handleCameraFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    setIgnoredFiles(false);

    if (!file || pagesRef.current.length >= MAX_PAGES) return;

    const rotation = await readDefaultRotation(file);
    if (pagesRef.current.length >= MAX_PAGES) return;
    const page = {
      id: nextId.current,
      file,
      url: URL.createObjectURL(file),
      mode: defaultMode,
      rotation,
    };
    nextId.current += 1;
    replacePages([...pagesRef.current, page]);
  }

  async function handleGalleryFilesChange(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    input.value = "";
    setIgnoredFiles(false);
    const rotations = await Promise.all(files.map(readDefaultRotation));

    const nextPages = [...pagesRef.current];
    let skippedFiles = false;
    for (const [fileIndex, file] of files.entries()) {
      if (nextPages.length >= MAX_PAGES) {
        skippedFiles = true;
        continue;
      }

      nextPages.push({
        id: nextId.current,
        file,
        url: URL.createObjectURL(file),
        mode: defaultMode,
        rotation: rotations[fileIndex] ?? 0,
      });
      nextId.current += 1;
    }

    if (nextPages.length !== pagesRef.current.length) replacePages(nextPages);
    setIgnoredFiles(skippedFiles);
  }

  function movePage(id: number, direction: -1 | 1) {
    const currentPages = pagesRef.current;
    const index = currentPages.findIndex((page) => page.id === id);
    const targetIndex = index + direction;
    if (index < 0 || targetIndex < 0 || targetIndex >= currentPages.length) return;

    const nextPages = [...currentPages];
    [nextPages[index], nextPages[targetIndex]] = [nextPages[targetIndex], nextPages[index]];
    replacePages(nextPages);
  }

  function removePage(id: number) {
    const page = pagesRef.current.find((item) => item.id === id);
    if (!page) return;

    URL.revokeObjectURL(page.url);
    replacePages(pagesRef.current.filter((item) => item.id !== id));
  }

  async function handleBuildPdf() {
    if (isBuilding || pagesRef.current.length === 0) return;

    setIsBuilding(true);
    setPdfError(null);
    setProgressLabel("Préparation du moteur...");
    setProgressPercent(null);
    try {
      const bytes = await buildPdfFromImages(
        pagesRef.current.map((page) => page.file),
        (current, total) => {
          setProgressLabel(current === 0
            ? "Préparation du moteur..."
            : "Page " + current + " sur " + total + "...");
        },
        pagesRef.current.map((page) => page.mode),
        pagesRef.current.map((page) => page.rotation),
        setProgressPercent,
      );
      const file = new File([new Uint8Array(bytes)], buildScanFileName(new Date()), { type: "application/pdf" });
      if (pdfUrlRef.current) URL.revokeObjectURL(pdfUrlRef.current);
      const url = URL.createObjectURL(file);
      pdfUrlRef.current = url;
      setPdfFile(file);
      onPdfChange?.(file);
      setPdfUrl(url);
    } catch (error) {
      setPdfError(error instanceof Error ? error.message : "Création du PDF impossible.");
    } finally {
      setIsBuilding(false);
      setProgressLabel(null);
      setProgressPercent(null);
    }
  }

  useEffect(() => () => {
    pagesRef.current.forEach((page) => URL.revokeObjectURL(page.url));
    if (pdfUrlRef.current) URL.revokeObjectURL(pdfUrlRef.current);
    pagesRef.current = [];
    pdfUrlRef.current = null;
  }, []);

  return (
    <section aria-label="Capture de pages" className="space-y-3">
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={handleCameraFileChange}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        onChange={handleGalleryFilesChange}
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => cameraInputRef.current?.click()}
          disabled={pages.length >= MAX_PAGES}
          className={`min-h-[44px] ${adminSecondaryButtonClass}`}
        >
          Prendre une photo
        </button>
        <button
          type="button"
          onClick={() => galleryInputRef.current?.click()}
          disabled={pages.length >= MAX_PAGES}
          className={`min-h-[44px] ${adminSecondaryButtonClass}`}
        >
          Choisir des images
        </button>
      </div>
      {pages.length >= MAX_PAGES && (
        <p>
          {ignoredFiles
            ? "Maximum 20 pages. Certaines images ont été ignorées."
            : "Maximum 20 pages."}
        </p>
      )}
      <p aria-live="polite">
        {pages.length} {pages.length === 1 ? "page" : "pages"}
      </p>
      <ol className="space-y-3">
        {pages.map((page, index) => {
          const pageNumber = index + 1;

          return (
            <li
              key={page.id}
              className="flex flex-wrap items-center gap-3 rounded-[var(--radius-rounded)] border border-[color:var(--color-border)] p-3"
            >
              <span className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-rounded)] bg-slate-100">
                <img
                  src={page.url}
                  alt={"Page " + pageNumber}
                  style={{ transform: "rotate(" + page.rotation + "deg)" }}
                  className="max-h-24 max-w-24 object-contain transition-transform duration-200 motion-reduce:transition-none"
                />
              </span>
              <span>Page {pageNumber}</span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-label={"Monter la page " + pageNumber}
                  onClick={() => movePage(page.id, -1)}
                  disabled={index === 0}
                  className={`min-h-[44px] ${adminSecondaryButtonClass}`}
                >
                  Monter
                </button>
                <button
                  type="button"
                  aria-label={"Descendre la page " + pageNumber}
                  onClick={() => movePage(page.id, 1)}
                  disabled={index === pages.length - 1}
                  className={`min-h-[44px] ${adminSecondaryButtonClass}`}
                >
                  Descendre
                </button>
                <button
                  type="button"
                  aria-label={"Pivoter la page " + pageNumber}
                  onClick={() => rotatePage(page.id)}
                  disabled={isBuilding}
                  className={`min-h-[44px] ${adminSecondaryButtonClass}`}
                >
                  <RotateCw size={16} aria-hidden="true" className="mr-1 inline" />
                  Pivoter
                </button>
                <button
                  type="button"
                  aria-label={"Supprimer la page " + pageNumber}
                  onClick={() => removePage(page.id)}
                  className={`min-h-[44px] ${adminSecondaryButtonClass}`}
                >
                  Supprimer
                </button>
              </div>
              <fieldset className="flex flex-wrap items-center gap-2">
                <legend className="sr-only">Format de la page {pageNumber}</legend>
                <label className="flex items-center gap-1 text-sm">
                  <input
                    type="radio"
                    name={"pageMode-" + page.id}
                    value="text"
                    checked={page.mode === "text"}
                    disabled={isBuilding}
                    onChange={() => handlePageModeChange(page.id, "text")}
                  />
                  Texte
                </label>
                <label className="flex items-center gap-1 text-sm">
                  <input
                    type="radio"
                    name={"pageMode-" + page.id}
                    value="photo"
                    checked={page.mode === "photo"}
                    disabled={isBuilding}
                    onChange={() => handlePageModeChange(page.id, "photo")}
                  />
                  Photo
                </label>
              </fieldset>
            </li>
          );
        })}
      </ol>
      {pages.length <= 1 && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Format du PDF</legend>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="scanPdfMode"
                value="text"
                checked={(pages[0]?.mode ?? defaultMode) === "text"}
                disabled={isBuilding}
                onChange={() => handleModeChange("text")}
              />
              PDF texte uniquement (recommandé)
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="scanPdfMode"
                value="photo"
                checked={(pages[0]?.mode ?? defaultMode) === "photo"}
                disabled={isBuilding}
                onChange={() => handleModeChange("photo")}
              />
              PDF photo (secours si le texte est illisible)
            </label>
          </div>
          <p className="text-sm text-slate-600">Si le texte est illisible, choisis PDF photo : la photo reste la référence.</p>
        </fieldset>
      )}
      <button
        type="button"
        onClick={handleBuildPdf}
        disabled={pages.length === 0 || isBuilding}
        className={`min-h-[44px] ${adminAccentButtonClass}`}
      >
        {isBuilding ? (
          <span className="inline-flex items-center gap-2">
            <LoaderCircle size={18} aria-hidden="true" className="motion-safe:animate-spin" />
            Création du PDF…
          </span>
        ) : "Créer le PDF"}
      </button>
      {isBuilding && progressLabel && (
        <div className="space-y-1" aria-live="polite">
          <div className="flex items-center justify-between text-sm text-slate-700">
            <span>{progressLabel}</span>
            {progressPercent !== null ? <span className="font-semibold tabular-nums">{progressPercent} %</span> : null}
          </div>
          <div
            role="progressbar"
            aria-label="Création du PDF"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPercent ?? undefined}
            className="h-2 overflow-hidden rounded-full bg-slate-200"
          >
            {progressPercent !== null ? (
              <div
                className="h-full origin-left rounded-full bg-[color:var(--color-primary)] transition-transform duration-300 ease-out motion-reduce:transition-none"
                style={{ transform: "scaleX(" + progressPercent / 100 + ")" }}
              />
            ) : (
              <div className="h-full w-1/3 rounded-full bg-[color:var(--color-primary)] motion-safe:animate-pulse" />
            )}
          </div>
        </div>
      )}
      {pdfError && <p role="alert">{pdfError}</p>}
      {pdfFile && pdfUrl && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-rounded)] border border-[color:var(--color-border)] bg-white p-3">
          <p className="flex min-w-0 items-center gap-2 text-sm text-[color:var(--color-text)]">
            <FileText size={18} aria-hidden="true" className="shrink-0 text-[color:var(--color-primary-text)]" />
            <span className="truncate font-medium">{pdfFile.name}</span>
            <span className="shrink-0 text-slate-600">
              (
              {pdfFile.size >= 1048576
                ? (pdfFile.size / 1048576).toFixed(1) + " Mo"
                : Math.round(pdfFile.size / 1024) + " Ko"}
              )
            </span>
          </p>
          <a
            href={pdfUrl}
            target="_blank"
            rel="noopener"
            className={`group min-h-[44px] ${adminSecondaryButtonClass} hover:border-[color:var(--color-primary)] hover:text-[color:var(--color-primary-text)]`}
          >
            Ouvrir le PDF
            <ExternalLink
              size={16}
              aria-hidden="true"
              className="transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0 motion-reduce:group-hover:translate-y-0"
            />
            <span className="sr-only"> (nouvel onglet)</span>
          </a>
        </div>
      )}
    </section>
  );
}
