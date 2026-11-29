import { buildUniversityHostnames } from "./university-hostnames.mjs";

export const STUDENT_INSTALL_PATH = "/installer";

/**
 * Lien du QR code étudiant : page publique /installer de l'université ({slug}.{domaine}).
 * Renvoie null si le slug ou le domaine est invalide (aucune adresse fabriquée).
 * @param {{ slug: unknown, studentRootDomain: unknown, secure: boolean }} input
 * @returns {string | null}
 */
export function buildStudentInstallUrl({ slug, studentRootDomain, secure }) {
  let hostnames;
  try {
    hostnames = buildUniversityHostnames(slug, studentRootDomain, studentRootDomain);
  } catch {
    return null;
  }
  return `${secure ? "https" : "http"}://${hostnames.students}${STUDENT_INSTALL_PATH}`;
}
