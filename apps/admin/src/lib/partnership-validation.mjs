export const ALLOWED_OPERATORS = ["Orange Money", "Moov Money", "Wave"];

// Préfixes mobiles du Burkina Faso (plan ARCEP, communication UIT du 4.V.2023).
// Airtel Burkina est devenu Orange Burkina. Le fixe et tout préfixe inconnu sont refusés.
const ORANGE_PREFIXES = ["05", "06", "07", "54", "55", "56", "57", "64", "65", "66", "67", "74", "75", "76", "77"];
const MOOV_PREFIXES = ["01", "02", "03", "50", "51", "52", "60", "61", "62", "63", "70", "71", "72", "73"];
const TELECEL_PREFIXES = ["58", "68", "69", "78", "79"];

export const NOT_MOBILE_PHONE_MESSAGE = "Ce numéro n’est pas un numéro mobile du Burkina Faso.";

const OPERATOR_MISMATCH_MESSAGES = {
  "Orange Money": "Ce numéro n’est pas un numéro Orange. Choisissez le bon opérateur ou un autre numéro.",
  "Moov Money": "Ce numéro n’est pas un numéro Moov. Choisissez le bon opérateur ou un autre numéro.",
};

// Réseau mobile du numéro normalisé (+226 suivi de 8 chiffres), ou null (fixe, inconnu, mal formé).
export function detectBurkinaMobileNetwork(phone) {
  if (typeof phone !== "string") return null;
  const match = /^\+226(\d{8})$/.exec(phone);
  if (!match) return null;
  const prefix = match[1].slice(0, 2);
  if (ORANGE_PREFIXES.includes(prefix)) return "orange";
  if (MOOV_PREFIXES.includes(prefix)) return "moov";
  if (TELECEL_PREFIXES.includes(prefix)) return "telecel";
  return null;
}

// Accord du 05/12 : Orange et Moov exigent un préfixe de leur réseau ; Wave accepte tout numéro mobile.
// Renvoie null si le numéro convient à l'opérateur, sinon le message d'erreur.
export function checkPayoutPhoneForOperator(operator, phone) {
  if (!ALLOWED_OPERATORS.includes(operator)) return "Choisissez l’opérateur Mobile Money.";
  const network = detectBurkinaMobileNetwork(phone);
  if (network === null) return NOT_MOBILE_PHONE_MESSAGE;
  if (operator === "Orange Money" && network !== "orange") return OPERATOR_MISMATCH_MESSAGES[operator];
  if (operator === "Moov Money" && network !== "moov") return OPERATOR_MISMATCH_MESSAGES[operator];
  return null;
}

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
    errors.operator = "Opérateur non reconnu. Choisissez Orange Money, Moov Money ou Wave.";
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

