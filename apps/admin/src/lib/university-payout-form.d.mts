export function parseUniversityPayoutForm(input: {
  amount: unknown;
  reference: unknown;
  transferredAt: unknown;
}):
  | { ok: true; amountXof: number; operatorReference: string; transferredAt: Date }
  | { ok: false; message: string };
export function formatPayoutHistoryLabel(count: unknown): string;
export function formatPayoutDateTimeValue(date: unknown): string;
export function universityPayoutRefusalMessage(reason: unknown): string;
