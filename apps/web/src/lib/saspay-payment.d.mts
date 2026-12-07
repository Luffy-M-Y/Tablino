export const SASPAY_PROVIDER: string;
export const SASPAY_API_BASES: { live: string; sandbox: string };
export const PAYMENT_REFERENCE_TTL_SECONDS: number;

export type SasPayEnvironment = "live" | "sandbox";

export type SasPayConfig =
  | { ok: true; environment: SasPayEnvironment; apiBase: string; apiKey: string; sandboxInProduction: boolean }
  | { ok: false };

export type SasPaySession = {
  id: string;
  status: string;
  amount: number;
  currency: string | null;
  userId: string | null;
  universityId: string | null;
  plan: string | null;
};

export type SasPaySessionStatus = { id: string; status: string; transactionId: string | null };

export type SasPayPayment = {
  id: string;
  status: string;
  requestedAmount: number;
  debitedAmount: number;
  feeChargeMode: string | null;
  clientFee: number;
  netAmount: number;
  currency: string | null;
};

export type SasPayConfirmationFailure =
  | "reference_mismatch"
  | "pending"
  | "failed"
  | "owner_mismatch"
  | "plan_mismatch"
  | "currency_mismatch"
  | "amount_mismatch"
  | "client_fee";

export type SasPayConfirmation =
  | { ok: true; transactionId: string; amount: number; plan: string; netAmount: number | null }
  | { ok: false; reason: SasPayConfirmationFailure };

export function isSasPayId(value: unknown): value is string;
export function resolveSasPayConfig(env: {
  NODE_ENV?: string;
  SASPAY_ENVIRONMENT?: string;
  SASPAY_API_KEY?: string;
}): SasPayConfig;
export function isSasPayCheckoutUrl(value: unknown, environment: string): value is string;
export function isSameOriginRequest(origin: string | null, host: string | null): boolean;
export function buildPaymentReturnUrl(host: string | null, secure: boolean): string | null;
export function formatSasPayAmount(amount: number): string | null;
export function buildCheckoutRequest(input: {
  amount: number;
  description: string;
  returnUrl: string;
  customerEmail: string;
  customerName: string | null;
  metadata: { user_id: string; university_id: string; plan: string };
}): Record<string, unknown> | null;
export function describeSasPayFailure(status: number | string, body: unknown): {
  status: number | string;
  errorCode: string | null;
  fields: string[];
  dataKeys: string[];
  idValid: boolean;
  checkoutHost: string | null;
};
export function parseCheckoutCreateResponse(
  body: unknown,
  environment: string,
): { ok: true; sessionId: string; checkoutUrl: string } | { ok: false };
export function parseCheckoutSession(body: unknown): { ok: true; session: SasPaySession } | { ok: false };
export function parseCheckoutStatus(body: unknown): { ok: true; status: SasPaySessionStatus } | { ok: false };
export function parsePaymentVerification(body: unknown): { ok: true; payment: SasPayPayment } | { ok: false };
export function decideSasPayConfirmation(input: {
  sessionId: string;
  session: SasPaySession | null;
  status: SasPaySessionStatus;
  payment: SasPayPayment | null;
  expected: { userId: string; universityId: string; plan: string; amount: number };
}): SasPayConfirmation;
export function resolveNetAmount(netAmount: number, amount: number): number | null;
export const WEBHOOK_TOLERANCE_SECONDS: number;
export const WEBHOOK_MAX_BYTES: number;
export function readLimitedText(stream: ReadableStream<Uint8Array> | null, maxBytes: number): Promise<string | null>;
export function verifyWebhookSignature(input: {
  rawBody: string;
  signature: string | null;
  timestamp: string | null;
  secret: string | undefined;
  now: Date;
}):
  | { ok: true; payload: Record<string, unknown> }
  | { ok: false; reason: "missing_secret" | "invalid_signature" | "stale_timestamp" | "invalid_body" };
export function parseWebhookEvent(payload: unknown): { event: string | null; transactionId: string | null };
export function createPaymentReferenceToken(input: {
  reference: string;
  userId: string;
  now: Date;
  secret: string | undefined;
}): string | null;
export function verifyPaymentReferenceToken(
  token: string | undefined,
  input: { userId: string; now: Date; secret: string | undefined },
): string | null;
