// Éditeur du site et responsable du traitement (loi 001-2021/AN, art. 16).
// SEULE constante à remplir avant la mise en ligne, lue par le web et l'admin :
// tant qu'un champ vaut null, leurs proxys refusent de servir en production (503).
// Aucune dépendance : importé par les proxys (entrée @tablino/auth/legal-publisher).

export const LEGAL_PUBLISHER = Object.freeze({
  /** Nom de la personne physique ou dénomination de l'entreprise. */
  name: null,
  /** « Personne physique » ou forme de l'entreprise (SARL, SAS…). */
  legalForm: null,
  /** Adresse postale complète. */
  address: null,
  /** RCCM et IFU pour une entreprise ; pièce d'identité exclue (jamais publiée). */
  registration: null,
  /** Directeur de la publication (personne physique). */
  publicationDirector: null,
  /** Hébergeur du serveur : dénomination et adresse. */
  hostName: null,
  hostAddress: null,
});

/** Vrai si chaque champ de l'éditeur est une chaîne non vide. */
export function isLegalPublisherComplete(publisher) {
  if (publisher === null || typeof publisher !== "object") return false;
  const values = Object.values(publisher);
  return values.length > 0 && values.every((value) => typeof value === "string" && value.trim() !== "");
}

/** 503 en production tant que l'éditeur n'est pas rempli, sinon null. */
export function decideLegalPublisherRefusal(nodeEnv, publisher) {
  if (nodeEnv !== "production") return null;
  return isLegalPublisherComplete(publisher) ? null : 503;
}
