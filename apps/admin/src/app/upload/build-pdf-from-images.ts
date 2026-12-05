import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import {
  computeScaledSize,
  isFooterLine,
  medianOf,
  normalizeBulletWords,
  normalizeHeadingWords,
  rotatedSize,
  scanProgressPercent,
  type ScanRotation,
} from "@/lib/scan-pages.mjs";

export type ScanPdfMode = "text" | "photo";

function sanitizeRecognizedWord(text: string): string {
  let sanitizedText = "";
  for (let index = 0; index < text.length; index += 1) {
    let code = text.charCodeAt(index);
    if (code === 8216 || code === 8217) code = 39;
    if (code === 8220 || code === 8221) code = 34;
    if (code === 8211 || code === 8212) code = 45;
    if (code === 339) {
      sanitizedText += "oe";
      continue;
    }
    if (code === 338) {
      sanitizedText += "OE";
      continue;
    }
    if (code === 8230) {
      sanitizedText += "...";
      continue;
    }
    if ((code >= 32 && code <= 126) || (code >= 160 && code <= 255)) {
      sanitizedText += String.fromCharCode(code);
    }
  }
  return sanitizedText;
}

type OcrWord = { text?: string };
type OcrBox = { y0: number; y1: number };
type OcrLine = { words?: OcrWord[]; bbox?: OcrBox };
type OcrParagraph = { lines?: OcrLine[] };
type OcrBlock = { paragraphs?: OcrParagraph[] };

function lineHeight(line: OcrLine | undefined): number {
  return line && line.bbox ? line.bbox.y1 - line.bbox.y0 : 0;
}

function extractTextParagraphs(blocks: (OcrBlock | undefined)[], pageHeight: number): string[] {
  const paragraphs: string[] = [];
  const medianHeight = medianOf(
    (blocks ?? []).flatMap((block) => (block?.paragraphs ?? []).flatMap((paragraph) => (paragraph?.lines ?? []).map(lineHeight))),
  );
  for (const block of blocks ?? []) {
    if (!block || !block.paragraphs) continue;
    for (const paragraph of block.paragraphs) {
      if (!paragraph || !paragraph.lines) continue;
      // Puce creuse « ◦ » lue « « » : seulement si le paragraphe ne ferme aucune citation.
      const quoteIsBullet = !paragraph.lines.some((line) => (line?.words ?? []).some((word) => (word?.text ?? "").includes("»")));
      const lines: string[] = [];
      for (const line of paragraph.lines) {
        if (!line || !line.words) continue;
        // Pied de page (bas de page, petits caractères) : retiré du texte.
        if (line.bbox && isFooterLine({ top: line.bbox.y0, height: lineHeight(line), pageHeight, medianHeight })) continue;
        const rawWords: string[] = [];
        for (const word of line.words) {
          const text = word && word.text ? word.text.trim() : "";
          if (text) rawWords.push(text);
        }
        // Puce lue « e », « o » ou « • » en début de ligne : remplacée par un tiret ; titre « |. » : « I. ».
        const words: string[] = [];
        for (const text of normalizeHeadingWords(normalizeBulletWords(rawWords, { quoteIsBullet }))) {
          const sanitizedText = sanitizeRecognizedWord(text);
          if (!sanitizedText) continue;
          words.push(sanitizedText);
        }
        if (words.length > 0) {
          lines.push(words.join(" "));
        }
      }
      if (lines.length > 0) {
        paragraphs.push(lines.join("\n"));
      }
    }
  }
  return paragraphs;
}

function wrapTextLines(font: { widthOfTextAtSize: (value: string, size: number) => number }, text: string, maxWidth: number): string[] {
  const paragraphs = text.split("\n\n");
  const lines: string[] = [];
  const pageWidth = maxWidth;
  for (const paragraph of paragraphs) {
    const rawLines = paragraph.split("\n");
    for (const rawLine of rawLines) {
      const words = rawLine.split(" ");
      let currentLine = "";
      for (const rawWord of words) {
        const word = sanitizeRecognizedWord(rawWord);
        if (!word) continue;
        const candidate = currentLine ? currentLine + " " + word : word;
        if (font.widthOfTextAtSize(candidate, 11) <= pageWidth) {
          currentLine = candidate;
          continue;
        }
        if (currentLine) {
          lines.push(currentLine);
          currentLine = word;
          continue;
        }
        const maxChars = 1;
        if (word.length <= maxChars) {
          currentLine = word;
          continue;
        }
        let prefix = "";
        for (let index = 0; index < word.length; index += 1) {
          const candidateChar = prefix + word[index];
          if (font.widthOfTextAtSize(candidateChar, 11) <= pageWidth) {
            prefix = candidateChar;
            continue;
          }
          if (prefix) {
            lines.push(prefix);
            prefix = word[index];
          } else {
            prefix = word[index];
          }
        }
        if (prefix) {
          currentLine = prefix;
        }
      }
      if (currentLine) {
        lines.push(currentLine);
      }
    }
    lines.push("");
  }
  return lines;
}

export async function buildPdfFromImages(
  files: File[],
  onProgress: ((current: number, total: number) => void) | undefined,
  modes: ScanPdfMode[],
  rotations: ScanRotation[] = [],
  onPercent?: (percent: number) => void,
): Promise<Uint8Array> {
  if (files.length === 0) throw new Error("Aucune image.");
  onProgress?.(0, files.length);
  // Progression réelle : avancement de la lecture (OCR) de la page en cours, rapporté au document.
  let currentPageIndex = 0;

  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const tesseract = await import("tesseract.js").catch(() => {
    throw new Error("OCR indisponible.");
  });
  const base = window.location.origin + "/tesseract";
  // Langue servie sans « .gz » (gzip détecté par Tesseract) : les gestionnaires de
  // téléchargement (IDM) interceptent les URL en .gz. errorHandler : sans lui, un échec
  // de chargement de la langue laisse createWorker en attente sans fin.
  const worker = await new Promise<Awaited<ReturnType<typeof tesseract.createWorker>>>((resolve, reject) => {
    const fail = () => reject(new Error("OCR indisponible."));
    tesseract.createWorker("fra", undefined, {
      workerPath: base + "/worker.min.js",
      corePath: base + "/tesseract-core-lstm.wasm.js",
      langPath: base + "/lang",
      gzip: false,
      errorHandler: fail,
      logger: (message) => {
        if (message.status === "recognizing text") {
          onPercent?.(scanProgressPercent(currentPageIndex, files.length, message.progress));
        }
      },
    }).then(resolve, fail);
  });

  try {
    for (const [index, file] of files.entries()) {
      currentPageIndex = index;
      onProgress?.(index + 1, files.length);
      onPercent?.(scanProgressPercent(index, files.length, 0));
      let bitmap: ImageBitmap;
      try {
        bitmap = await createImageBitmap(file);
      } catch {
        throw new Error("Image illisible : " + file.name);
      }

      const scaled = computeScaledSize(bitmap.width, bitmap.height);
      if (!scaled) {
        bitmap.close();
        throw new Error("Dimensions invalides.");
      }
      // Page tournée d'un quart de tour si besoin (photo prise en paysage) : le canevas prend le format final.
      const rotation = rotations[index] ?? 0;
      const size = rotatedSize(scaled.width, scaled.height, rotation);

      const canvas = document.createElement("canvas");
      canvas.width = size.width;
      canvas.height = size.height;
      const context = canvas.getContext("2d");
      if (!context) {
        bitmap.close();
        throw new Error("Contexte canvas indisponible.");
      }

      context.translate(size.width / 2, size.height / 2);
      context.rotate((rotation * Math.PI) / 180);
      context.drawImage(bitmap, -scaled.width / 2, -scaled.height / 2, scaled.width, scaled.height);
      context.setTransform(1, 0, 0, 1, 0, 0);
      bitmap.close();

      const mode = modes[index] ?? "text";

      if (mode === "text") {
        const result = await worker.recognize(canvas, {}, { blocks: true }).catch(() => {
          throw new Error("OCR impossible : " + file.name);
        });
        const paragraphs = extractTextParagraphs(result.data.blocks ?? [], canvas.height);
        if (paragraphs.length === 0) {
          throw new Error("Aucun texte détecté : page " + (index + 1) + ".");
        }

        let page = pdf.addPage([595, 842]);
        let y = 842 - 50;
        const maxWidth = 595 - 100;
        const lines = wrapTextLines(font, paragraphs.join("\n\n"), maxWidth);
        for (const line of lines) {
          if (!line) {
            y -= 14;
            continue;
          }
          if (y - 14 < 50) {
            page = pdf.addPage([595, 842]);
            y = 842 - 50;
          }
          page.drawText(line, { x: 50, y: y, size: 11, font: font, color: rgb(0, 0, 0) });
          y -= 14;
        }
        continue;
      }

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((resultBlob) => {
          if (!resultBlob) {
            reject(new Error("Export JPEG impossible."));
            return;
          }
          resolve(resultBlob);
        }, "image/jpeg", 0.8);
      });

      const image = await pdf.embedJpg(await blob.arrayBuffer());
      const page = pdf.addPage([size.width, size.height]);
      page.drawImage(image, {
        x: 0,
        y: 0,
        width: size.width,
        height: size.height,
      });

      const result = await worker.recognize(canvas, {}, { blocks: true }).catch(() => {
        throw new Error("OCR impossible : " + file.name);
      });

      for (const block of result.data.blocks ?? []) {
        for (const paragraph of block.paragraphs) {
          for (const line of paragraph.lines) {
            for (const word of line.words) {
              const text = word.text.trim();
              if (!text) continue;

              const height = word.bbox.y1 - word.bbox.y0;
              if (height < 1) continue;

              const options = {
                x: word.bbox.x0,
                y: size.height - word.bbox.y1,
                size: height,
                font: font,
                opacity: 0,
              };
              try {
                page.drawText(text, options);
              } catch {
                const sanitizedText = sanitizeRecognizedWord(text);
                if (!sanitizedText) continue;

                try {
                  page.drawText(sanitizedText, options);
                } catch {
                  continue;
                }
              }
            }
          }
        }
      }
    }

    return await pdf.save();
  } finally {
    await worker.terminate();
  }
}
