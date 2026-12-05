import { getUniversityAppIdentity } from "@/lib/queries";
import { getCurrentUniversityIdOrNull } from "@/lib/university";

/**
 * Sigle de l'université de l'hôte (ex. « ISCOM »), à côté du nom MyTablino (demande de M-Y du 04/12).
 * Rien hors d'un hôte d'université, sans sigle, ou si la lecture échoue : l'affichage n'est jamais bloqué.
 * À rendre dans un <Suspense> : il lit les en-têtes de la requête.
 */
export async function UniversityTag({ className }: { className: string }) {
  let acronym: string | null = null;
  try {
    const universityId = await getCurrentUniversityIdOrNull();
    if (universityId !== null) {
      acronym = (await getUniversityAppIdentity(universityId))?.acronym?.trim() || null;
    }
  } catch {
    acronym = null;
  }
  if (acronym === null) return null;
  return <span className={className}>{acronym}</span>;
}
