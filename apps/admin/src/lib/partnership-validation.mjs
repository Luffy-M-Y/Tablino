export const ALLOWED_OPERATORS = ["Orange Money", "Moov Money"];

function isChecked(value) {
  return value === true || value === "on" || value === "true";
}

export function validatePartnershipInput(input) {
  const errors = {};

  if (!input || typeof input !== "object") {
    return {
      ok: false,
      errors: { form: "Données de formulaire invalides." },
    };
  }

  const operator = typeof input.operator === "string" ? input.operator.trim() : "";
  if (!ALLOWED_OPERATORS.includes(operator)) {
    errors.operator = "Opérateur non reconnu. Choisissez Orange Money ou Moov Money.";
  }

  const holderName = typeof input.holderName === "string" ? input.holderName.trim() : "";
  if (holderName.length < 2 || holderName.length > 100) {
    errors.holderName = "Le nom du titulaire doit comporter entre 2 et 100 caractères.";
  }

  const acceptContract = isChecked(input.acceptContract);
  if (!acceptContract) {
    errors.acceptContract = "Vous devez accepter les conditions de publication pour valider l’espace.";
  }

  // Attestations de l'établissement (accord du 05/12) : obligatoires, contrôlées ici aussi.
  if (!isChecked(input.certifyAuthorsConsent)) {
    errors.certifyAuthorsConsent = "Vous devez certifier l’autorisation des auteurs pour publier ces archives.";
  }
  if (!isChecked(input.acceptContentResponsibility)) {
    errors.acceptContentResponsibility = "Vous devez reconnaître la responsabilité de l’établissement sur le contenu publié.";
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    data: {
      operator,
      holderName,
      acceptContract: true,
      certifyAuthorsConsent: true,
      acceptContentResponsibility: true,
    },
  };
}

