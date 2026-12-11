import { openStoredObject } from "@tablino/storage";
import { VIEW_MAX_BYTES, isFileId, isViewableSize, viewableContentType } from "@/lib/file-download.mjs";
import { getDownloadableFileKey } from "@/lib/queries";
import { getCurrentUniversityId } from "@/lib/university";

const NO_STORE = { "Cache-Control": "no-store" } as const;

// « Voir » un fichier (accord du 03/12) : mêmes contrôles que le téléchargement (session
// étudiante, université, publication et accès), PDF et images seulement, 50 Mo au plus.
// Le fichier est relayé depuis R2 par le serveur et lu par la page (fetch), qui l'ouvre
// ensuite en blob: dans un nouvel onglet. L'adresse n'a pas d'extension et la réponse
// n'annonce pas de type PDF ou image : les gestionnaires de téléchargement (IDM) ne la
// prennent pas. Une navigation directe est refusée : cette route ne sert que la page.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (request.headers.get("sec-fetch-mode") === "navigate") {
    return new Response(null, { status: 404, headers: NO_STORE });
  }
  const { id } = await params;
  if (!isFileId(id)) return new Response(null, { status: 404, headers: NO_STORE });

  const universityId = await getCurrentUniversityId();
  const fileKey = await getDownloadableFileKey(universityId, id);
  if (viewableContentType(fileKey, universityId) === null) {
    return new Response(null, { status: 404, headers: NO_STORE });
  }

  let stored: Awaited<ReturnType<typeof openStoredObject>>;
  try {
    stored = await openStoredObject(fileKey as string);
  } catch {
    return new Response(null, { status: 503, headers: NO_STORE });
  }
  if (!isViewableSize(stored.contentLength)) {
    await stored.body.cancel().catch(() => undefined);
    return new Response(null, { status: 413, headers: NO_STORE });
  }

  // Garde-fou : la limite tient même si R2 annonçait une taille fausse.
  let received = 0;
  const limited = stored.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        received += chunk.byteLength;
        if (received > VIEW_MAX_BYTES) {
          controller.error(new Error("view_too_large"));
          return;
        }
        controller.enqueue(chunk);
      },
    }),
  );

  return new Response(limited, {
    status: 200,
    headers: {
      ...NO_STORE,
      "Content-Type": "text/plain; charset=x-user-defined",
      "Content-Length": String(stored.contentLength),
      "Referrer-Policy": "no-referrer",
    },
  });
}
