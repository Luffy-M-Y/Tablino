export const ALLOWED_OPERATORS: readonly ["Orange Money", "Moov Money", "Wave"];
export type AllowedOperator = (typeof ALLOWED_OPERATORS)[number];

export const NOT_MOBILE_PHONE_MESSAGE: string;
export function detectBurkinaMobileNetwork(phone: unknown): "orange" | "moov" | "telecel" | null;
export function checkPayoutPhoneForOperator(operator: unknown, phone: unknown): string | null;

export type PartnershipValidationInput = {
  operator?: unknown;
  holderName?: unknown;
  acceptContract?: unknown;
  certifyAuthorsConsent?: unknown;
  acceptContentResponsibility?: unknown;
};

export type PartnershipValidationSuccess = {
  ok: true;
  data: {
    operator: AllowedOperator;
    holderName: string;
    acceptContract: true;
    certifyAuthorsConsent: true;
    acceptContentResponsibility: true;
  };
};

export type PartnershipValidationFailure = {
  ok: false;
  errors: Record<string, string>;
};

export type PartnershipValidationResult =
  | PartnershipValidationSuccess
  | PartnershipValidationFailure;

export function validatePartnershipInput(input: PartnershipValidationInput): PartnershipValidationResult;

