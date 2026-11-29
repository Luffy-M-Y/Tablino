import type { Admin2faFailureReason } from "./admin-2fa-gate.d.mts";

export type PhoneChangeFailureReason =
  | Admin2faFailureReason
  | "not_enabled"
  | "no_phone_change"
  | "invalid_new_code";

type WriteResult = Promise<{ ok: true } | { ok: false; reason: string }>;

export type PhoneChangeStartDeps<Key = unknown> = {
  readKey: () => Key | null;
  verifyCurrentCode: (input: { userId: string; code: unknown; nowMs: number }) =>
    Promise<{ ok: true } | { ok: false; reason: Admin2faFailureReason }>;
  generateSecret: () => string;
  encrypt: (secret: string, key: Key) => string;
  startPhoneChange: (input: { userId: string; pendingSecretEncrypted: string }) => WriteResult;
};

export type PhoneChangeConfirmDeps<Key = unknown> = {
  checkRateLimit: (userId: string) => Promise<{ allowed: boolean }>;
  recordFailure: (userId: string) => Promise<unknown>;
  resetAttempts: (userId: string) => Promise<unknown>;
  readKey: () => Key | null;
  getPhoneChange: (userId: string) =>
    Promise<{ ok: true; pendingSecretEncrypted: string | null } | { ok: false; reason: string }>;
  decrypt: (secretEncrypted: string, key: Key) => string | null;
  verifyCode: (input: { secret: string; code: string; nowMs: number; lastUsedStep: number | null }) =>
    { ok: true; step: number } | { ok: false };
  generateRecoveryCodes: () => string[];
  hashRecoveryCode: (code: string) => string | null;
  confirmPhoneChange: (input: {
    userId: string;
    pendingSecretEncrypted: string;
    step: number;
    recoveryCodeHashes: string[];
  }) => WriteResult;
};

export function getAdminTotpPhoneChangeMessage(reason: PhoneChangeFailureReason): string;
export function runAdminTotpPhoneChangeStart<Key>(input: {
  userId: string;
  code: unknown;
  nowMs: number;
  deps: PhoneChangeStartDeps<Key>;
}): Promise<{ ok: true; secret: string } | { ok: false; reason: PhoneChangeFailureReason }>;
export function runAdminTotpPhoneChangeConfirm<Key>(input: {
  userId: string;
  code: unknown;
  nowMs: number;
  deps: PhoneChangeConfirmDeps<Key>;
}): Promise<{ ok: true; recoveryCodes: string[] } | { ok: false; reason: PhoneChangeFailureReason }>;
