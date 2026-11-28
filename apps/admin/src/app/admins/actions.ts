"use server";

import {
  decryptTotpSecret,
  generateRecoveryCodes,
  hashRecoveryCode,
  readTotpEncryptionKey,
  verifyTotpCode,
} from "@tablino/auth";
import {
  checkRateLimit,
  confirmAdminTotpEnrollment,
  consumeAdminTotpRecoveryCode,
  enqueueAdminRevocationAlerts,
  getAdminTotpLoginState,
  processAdminRevocationAlertOutbox,
  recordAdminTotpLogin,
  recordFailure,
  resetAdminTotp,
  resetAttempts,
  revokeSuperAdminAccount,
} from "@tablino/db";
import { sendAdminRevocationAlertEmail } from "@tablino/email";
import { revalidatePath } from "next/cache";
import { requireAdminPermission } from "@/lib/authorization";
import { runAdmin2faVerification } from "@/lib/admin-2fa-gate.mjs";
import { runAdminRevocationAction } from "@/lib/admin-revocation-action.mjs";
import { getAdminRevocationMessage } from "@/lib/admin-revocation-messages.mjs";
import { runAdminTotpResetAction } from "@/lib/admin-totp-reset-action.mjs";

export type RevokeAdminActionState = {
  status: "idle" | "success" | "error";
  message: string | null;
};

function readStringField(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

export async function revokeAdminAction(
  _previousState: RevokeAdminActionState,
  formData: FormData,
): Promise<RevokeAdminActionState> {
  const actor = await requireAdminPermission("admins");

  const targetId = readStringField(formData, "targetId");
  const password = readStringField(formData, "password");

  const result = await runAdminRevocationAction({
    actor,
    targetId,
    password,
    revokeAccount: revokeSuperAdminAccount,
    enqueueAlerts: enqueueAdminRevocationAlerts,
    processAlerts: async () => processAdminRevocationAlertOutbox(
      (alert) => sendAdminRevocationAlertEmail(
        alert.recipientEmail,
        {
          revokerEmail: alert.revokerEmail,
          revokedEmail: alert.revokedEmail,
          role: alert.revokedRole,
          revokedAt: alert.revokedAt,
        },
      ),
    ),
  });

  if (result.ok) {
    revalidatePath("/admins");
    return {
      status: "success",
      message: getAdminRevocationMessage(result.reason),
    };
  }

  return {
    status: "error",
    message: getAdminRevocationMessage(result.reason),
  };
}

export type ResetTotpActionState = {
  status: "idle" | "success" | "error";
  message: string | null;
};

/** Remise à zéro de la 2FA d'un admin : super admin seul, avec son propre code. */
export async function resetAdminTotpAction(
  _previousState: ResetTotpActionState,
  formData: FormData,
): Promise<ResetTotpActionState> {
  const actor = await requireAdminPermission("totpReset");
  const result = await runAdminTotpResetAction({
    actorId: actor.id,
    targetId: formData.get("targetId"),
    code: formData.get("code"),
    nowMs: Date.now(),
    deps: {
      verifyActorCode: ({ userId, code, nowMs }) => runAdmin2faVerification({
        userId,
        code,
        nowMs,
        allowEnrollment: false,
        deps: {
          checkRateLimit: (id) => checkRateLimit("totp_verify", id),
          recordFailure: (id) => recordFailure("totp_verify", id),
          resetAttempts: (id) => resetAttempts("totp_verify", id),
          readKey: () => readTotpEncryptionKey(),
          getLoginState: (id) => getAdminTotpLoginState({ userId: id }),
          decrypt: decryptTotpSecret,
          verifyCode: verifyTotpCode,
          confirmEnrollment: confirmAdminTotpEnrollment,
          recordLogin: recordAdminTotpLogin,
          generateRecoveryCodes: () => generateRecoveryCodes(),
          hashRecoveryCode,
          consumeRecoveryCode: consumeAdminTotpRecoveryCode,
        },
      }),
      resetTotp: resetAdminTotp,
    },
  });
  if (result.ok) revalidatePath("/admins");
  return { status: result.ok ? "success" : "error", message: result.message };
}
