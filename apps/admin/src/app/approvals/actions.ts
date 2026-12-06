"use server";

import { approveUniversity, decidePayoutPhoneManualRequest, deletePendingUniversityRequest } from "@tablino/db";
import { sendUniversityApprovedEmail } from "@tablino/email";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdminPermission, requireSuperAdminAccess } from "@/lib/authorization";
import {
  buildRequestDeletionErrorMessage,
  resolveApprovalEmailStatus,
} from "@/lib/approval-messages.mjs";
import { notifyUniversityOfVerifiedPayoutPhone } from "@/lib/payout-phone-manual-alert";

export type ApprovalActionState = {
  status: "idle" | "success" | "error";
  message: string | null;
  warning?: string | null;
  percentage?: string;
  universityId?: string;
};

function readStringField(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

const PERCENTAGE_PATTERN = /^\d{1,3}([.,]\d{1,2})?$/;

function buildApprovalRedirect(params: Record<string, string>): never {
  const search = new URLSearchParams(params);
  redirect(`/approvals?${search.toString()}`);
}

export async function approveUniversityAction(
  _previousState: ApprovalActionState,
  formData: FormData,
): Promise<ApprovalActionState> {
  await requireAdminPermission("approvals");

  const universityId = readStringField(formData, "universityId").trim();
  const rawPercentage = readStringField(formData, "percentage").trim();

  if (!universityId) {
    buildApprovalRedirect({
      status: "error",
      reason: "missing_id",
    });
  }

  if (!PERCENTAGE_PATTERN.test(rawPercentage)) {
    buildApprovalRedirect({
      status: "error",
      reason: "invalid_percentage",
    });
  }

  const parsedNumber = parseFloat(rawPercentage.replace(",", "."));
  if (Number.isNaN(parsedNumber) || parsedNumber < 0 || parsedNumber > 100) {
    buildApprovalRedirect({
      status: "error",
      reason: "invalid_percentage",
    });
  }

  const revenueShareBps = Math.round(parsedNumber * 100);

  const result = await approveUniversity({
    universityId,
    revenueShareBps,
  });

  if (!result.ok) {
    buildApprovalRedirect({
      status: "error",
      reason: result.reason,
    });
  }

  const recipientEmails = result.recipientEmails ?? [];
  let sentCount = 0;

  for (const recipient of recipientEmails) {
    try {
      await sendUniversityApprovedEmail(recipient, result.universityName);
      sentCount++;
    } catch {
      // Email sending failure
    }
  }

  const emailStatus = resolveApprovalEmailStatus(recipientEmails.length, sentCount);

  revalidatePath("/approvals");

  buildApprovalRedirect({
    status: "success",
    name: result.universityName,
    share: String(rawPercentage),
    emailStatus,
    recipients: String(sentCount),
  });
}

export type DeleteRequestActionState = {
  status: "idle" | "error";
  message: string | null;
};

export async function deletePendingUniversityRequestAction(
  _previousState: DeleteRequestActionState,
  formData: FormData,
): Promise<DeleteRequestActionState> {
  const actor = await requireSuperAdminAccess();

  const result = await deletePendingUniversityRequest({
    actorId: actor.id,
    universityId: readStringField(formData, "universityId"),
    password: readStringField(formData, "password"),
  });

  if (!result.ok) {
    console.warn(JSON.stringify({ event: "university_request_delete_refused", reason: result.reason }));
    return { status: "error", message: buildRequestDeletionErrorMessage(result.reason) };
  }

  console.info(JSON.stringify({ event: "university_request_deleted", deletedAdmins: result.deletedAdmins }));
  revalidatePath("/approvals");
  revalidatePath("/");
  redirect("/approvals?status=deleted");
}

/**
 * Secours sans WhatsApp (accord du 04/12) : le super admin seul valide ou refuse le numéro
 * après son dépôt test hors ligne. La validation n'accepte pas le contrat : elle débloque le bouton
 * d'une université en attente ou confirme le numéro d'une université active ; l'université reçoit
 * un e-mail (un échec d'envoi ne bloque rien).
 */
export async function decidePayoutPhoneManualRequestAction(formData: FormData): Promise<void> {
  const actor = await requireSuperAdminAccess();
  const decisionField = readStringField(formData, "decision");
  const decision = decisionField === "approved" || decisionField === "rejected" ? decisionField : null;
  if (decision === null) redirect("/approvals?numero=erreur");

  let result;
  try {
    result = await decidePayoutPhoneManualRequest({
      actorId: actor.id,
      requestId: readStringField(formData, "requestId"),
      decision,
    });
  } catch {
    redirect("/approvals?numero=erreur");
  }

  if (!result.ok) {
    console.warn(JSON.stringify({ event: "payout_phone_manual_decision_refused", reason: result.reason }));
    redirect(result.reason === "already_decided" ? "/approvals?numero=deja" : "/approvals?numero=erreur");
  }

  console.info(JSON.stringify({ event: "payout_phone_manual_decided", decision }));
  let emailSent = false;
  if (decision === "approved" && result.notifyEmail) {
    emailSent = await notifyUniversityOfVerifiedPayoutPhone(result.notifyEmail, result.universityName);
  }
  revalidatePath("/approvals");
  redirect(
    decision === "rejected"
      ? "/approvals?numero=refuse"
      : emailSent ? "/approvals?numero=valide" : "/approvals?numero=valide-sans-email",
  );
}
