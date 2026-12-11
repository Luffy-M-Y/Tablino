export const WHATSAPP_CODE_PREFIX: "MYTABLINO";
export function hashPayoutPhone(phone: unknown, keyHex: unknown): string | null;
export function hashPayoutPhoneCode(code: unknown, keyHex: unknown): string | null;
export function generatePayoutPhoneCode(): string;
export function buildWhatsappVerificationLink(businessNumber: unknown, code: unknown): string | null;
export function readLimitedText(stream: ReadableStream<Uint8Array> | null | undefined, maxBytes: number): Promise<string | null>;
export function verifyWhatsappSignature(rawBody: unknown, signatureHeader: unknown, appSecret: unknown): boolean;
export function readWhatsappSubscriptionChallenge(params: URLSearchParams, verifyToken: unknown): string | null;
export function extractWhatsappVerificationMessages(payload: unknown): Array<{ phone: string; code: string }>;
export function formatBurkinaPhoneForDisplay(phone: unknown): string | null;
export function parsePayoutPhoneDecisionNotice(
  params: Record<string, string | string[] | undefined> | undefined,
): { kind: "success" | "warning" | "error"; text: string } | null;
