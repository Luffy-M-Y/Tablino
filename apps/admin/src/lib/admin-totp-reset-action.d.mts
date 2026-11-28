import type { Admin2faFailureReason } from "./admin-2fa-gate.d.mts";

export type AdminTotpResetActionDeps = {
  verifyActorCode: (input: { userId: string; code: unknown; nowMs: number }) =>
    Promise<{ ok: true } | { ok: false; reason: Admin2faFailureReason }>;
  resetTotp: (input: { actorId: string; targetId: string }) =>
    Promise<{ ok: true } | { ok: false; reason: string }>;
};

export function getAdminTotpResetMessage(reason: string): string;
export function runAdminTotpResetAction(input: {
  actorId: string;
  targetId: unknown;
  code: unknown;
  nowMs: number;
  deps: AdminTotpResetActionDeps;
}): Promise<{ ok: boolean; message: string }>;
