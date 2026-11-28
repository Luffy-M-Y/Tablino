"use server";

import {
  buildTotpUri,
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  readTotpEncryptionKey,
  verifyTotpCode,
} from "@tablino/auth";
import {
  cancelAdminTotpPhoneChange,
  checkRateLimit,
  confirmAdminTotpEnrollment,
  confirmAdminTotpPhoneChange,
  consumeAdminTotpRecoveryCode,
  getAdminTotpLoginState,
  getAdminTotpPhoneChange,
  getAdminTotpState,
  recordAdminTotpLogin,
  recordFailure,
  replaceAdminTotpRecoveryCodes,
  resetAttempts,
  startAdminTotpEnrollment,
  startAdminTotpPhoneChange,
} from "@tablino/db";
import { revalidatePath } from "next/cache";
import { forbidden } from "next/navigation";
import {
  getAdmin2faMessage,
  runAdmin2faRecoveryCodesRegeneration,
  runAdmin2faVerification,
} from "@/lib/admin-2fa-gate.mjs";
import {
  getAdminTotpPhoneChangeMessage,
  runAdminTotpPhoneChangeConfirm,
  runAdminTotpPhoneChangeStart,
} from "@/lib/admin-totp-phone-change.mjs";
import { requireAdminPermission } from "@/lib/authorization";
import { buildQrSvgPath, formatTotpSecretForDisplay } from "@/lib/totp-qr.mjs";

export type TotpEnrollState = {
  status: "idle" | "error" | "success";
  message: string | null;
  recoveryCodes?: string[];
  /** Changement de téléphone : QR code du nouveau secret, affiché une seule fois. */
  qr?: { qrSize: number; qrPath: string; secret: string };
};

const MISSING_KEY = "Double authentification indisponible : configuration du serveur incomplète.";

export async function startTotpEnrollmentAction(
  _previousState: TotpEnrollState,
  _formData: FormData,
): Promise<TotpEnrollState> {
  const user = await requireAdminPermission("adminHome");
  const key = readTotpEncryptionKey();
  if (key === null) return { status: "error", message: MISSING_KEY };

  const result = await startAdminTotpEnrollment({
    userId: user.id,
    secretEncrypted: encryptTotpSecret(generateTotpSecret(), key),
  });
  if (!result.ok) {
    if (result.reason === "already_enabled") {
      return { status: "error", message: "La double authentification est déjà active." };
    }
    forbidden();
  }
  revalidatePath("/securite");
  return { status: "idle", message: null };
}

export async function confirmTotpEnrollmentAction(
  _previousState: TotpEnrollState,
  formData: FormData,
): Promise<TotpEnrollState> {
  const user = await requireAdminPermission("adminHome");
  const key = readTotpEncryptionKey();
  if (key === null) return { status: "error", message: MISSING_KEY };

  const code = formData.get("code");
  if (typeof code !== "string" || !/^[0-9]{6}$/.test(code.replace(/\s/g, ""))) {
    return { status: "error", message: "Saisissez les 6 chiffres affichés par l’application." };
  }

  const state = await getAdminTotpState({ userId: user.id });
  if (!state.ok) forbidden();
  if (state.status === "enabled") {
    return { status: "error", message: "La double authentification est déjà active." };
  }
  if (state.status !== "pending") {
    return { status: "error", message: "Activation expirée. Recommencez." };
  }

  const secret = decryptTotpSecret(state.secretEncrypted, key);
  if (secret === null) {
    return { status: "error", message: "Activation illisible. Recommencez l’activation." };
  }

  const verification = verifyTotpCode({ secret, code, nowMs: Date.now(), lastUsedStep: null });
  if (!verification.ok) {
    return { status: "error", message: "Code incorrect. Vérifiez l’heure du téléphone et réessayez." };
  }

  const recoveryCodes = generateRecoveryCodes();
  const recoveryCodeHashes = recoveryCodes.map((recoveryCode) => hashRecoveryCode(recoveryCode));
  if (recoveryCodeHashes.some((hash) => hash === null)) return { status: "error", message: MISSING_KEY };

  const result = await confirmAdminTotpEnrollment({
    userId: user.id,
    secretEncrypted: state.secretEncrypted,
    step: verification.step,
    recoveryCodeHashes: recoveryCodeHashes as string[],
  });
  if (!result.ok) {
    if (result.reason === "not_pending") {
      return { status: "error", message: "Activation expirée. Recommencez." };
    }
    forbidden();
  }
  revalidatePath("/securite");
  return { status: "success", message: "Double authentification activée.", recoveryCodes };
}

/** Nouveaux codes de secours : exige un code de l'application d'authentification ou un code de secours valide. */
export async function regenerateRecoveryCodesAction(
  _previousState: TotpEnrollState,
  formData: FormData,
): Promise<TotpEnrollState> {
  const user = await requireAdminPermission("adminHome");
  const result = await runAdmin2faRecoveryCodesRegeneration({
    userId: user.id,
    code: formData.get("code"),
    nowMs: Date.now(),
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
      replaceRecoveryCodes: replaceAdminTotpRecoveryCodes,
    },
  });
  if (!result.ok) {
    if (result.reason === "not_authorized") forbidden();
    return { status: "error", message: getAdmin2faMessage(result.reason) };
  }
  revalidatePath("/securite");
  return { status: "success", message: "Nouveaux codes de secours créés.", recoveryCodes: result.recoveryCodes };
}

/** Changement de téléphone, étape 1 : code de l'ancien téléphone ou code de secours, puis nouveau QR code. */
export async function startTotpPhoneChangeAction(
  _previousState: TotpEnrollState,
  formData: FormData,
): Promise<TotpEnrollState> {
  const user = await requireAdminPermission("adminHome");
  const result = await runAdminTotpPhoneChangeStart({
    userId: user.id,
    code: formData.get("code"),
    nowMs: Date.now(),
    deps: {
      readKey: () => readTotpEncryptionKey(),
      verifyCurrentCode: ({ userId, code, nowMs }) => runAdmin2faVerification({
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
      generateSecret: () => generateTotpSecret(),
      encrypt: encryptTotpSecret,
      startPhoneChange: startAdminTotpPhoneChange,
    },
  });
  if (!result.ok) {
    if (result.reason === "not_authorized") forbidden();
    return { status: "error", message: getAdminTotpPhoneChangeMessage(result.reason) };
  }
  const state = await getAdminTotpState({ userId: user.id });
  const qr = buildQrSvgPath(buildTotpUri({ secret: result.secret, accountName: (state.ok ? state.email : null) ?? "admin" }));
  revalidatePath("/securite");
  if (qr === null) return { status: "error", message: "QR code indisponible. Annulez, puis recommencez." };
  return {
    status: "idle",
    message: null,
    qr: { qrSize: qr.size, qrPath: qr.path, secret: formatTotpSecretForDisplay(result.secret) },
  };
}

/** Changement de téléphone, étape 2 : un code du nouveau téléphone remplace l'ancien secret. */
export async function confirmTotpPhoneChangeAction(
  _previousState: TotpEnrollState,
  formData: FormData,
): Promise<TotpEnrollState> {
  const user = await requireAdminPermission("adminHome");
  const result = await runAdminTotpPhoneChangeConfirm({
    userId: user.id,
    code: formData.get("code"),
    nowMs: Date.now(),
    deps: {
      checkRateLimit: (id) => checkRateLimit("totp_verify", id),
      recordFailure: (id) => recordFailure("totp_verify", id),
      resetAttempts: (id) => resetAttempts("totp_verify", id),
      readKey: () => readTotpEncryptionKey(),
      getPhoneChange: (id) => getAdminTotpPhoneChange({ userId: id }),
      decrypt: decryptTotpSecret,
      verifyCode: verifyTotpCode,
      generateRecoveryCodes: () => generateRecoveryCodes(),
      hashRecoveryCode,
      confirmPhoneChange: confirmAdminTotpPhoneChange,
    },
  });
  if (!result.ok) {
    if (result.reason === "not_authorized") forbidden();
    return { status: "error", message: getAdminTotpPhoneChangeMessage(result.reason) };
  }
  revalidatePath("/securite");
  return {
    status: "success",
    message: "Nouveau téléphone enregistré. L’ancien ne donne plus de code valable. Vos anciens codes de secours sont annulés.",
    recoveryCodes: result.recoveryCodes,
  };
}

/** Abandon du changement de téléphone : l'ancien téléphone reste valable. */
export async function cancelTotpPhoneChangeAction(
  _previousState: TotpEnrollState,
  _formData: FormData,
): Promise<TotpEnrollState> {
  const user = await requireAdminPermission("adminHome");
  const result = await cancelAdminTotpPhoneChange({ userId: user.id });
  if (!result.ok) forbidden();
  revalidatePath("/securite");
  return { status: "idle", message: null };
}
