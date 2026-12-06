"use server";

import { getUniversityPayoutNumberEncrypted, recordUniversityPayout } from "@tablino/db";
import { revalidatePath } from "next/cache";
import { requireSuperAdminAccess } from "@/lib/authorization";
import { decryptPayoutNumberWithEnv } from "@/lib/payout-encryption.mjs";
import { hashPayoutPhone } from "@/lib/payout-phone-verification.mjs";
import { parseUniversityPayoutForm, universityPayoutRefusalMessage } from "@/lib/university-payout-form.mjs";

export type RecordPayoutActionState = {
  status: "idle" | "success" | "error";
  message: string | null;
};

/** Enregistre un versement fait à la main (accord du 05/12). Super admin seul. */
export async function recordUniversityPayoutAction(
  _previous: RecordPayoutActionState,
  formData: FormData,
): Promise<RecordPayoutActionState> {
  const actor = await requireSuperAdminAccess();
  const universityId = formData.get("universityId");
  if (typeof universityId !== "string" || universityId.length === 0) {
    return { status: "error", message: universityPayoutRefusalMessage("university_not_found") };
  }
  const parsed = parseUniversityPayoutForm({
    amount: formData.get("amount"),
    reference: formData.get("reference"),
    transferredAt: formData.get("transferredAt"),
  });
  if (!parsed.ok) return { status: "error", message: parsed.message };

  // Empreinte du numéro ACTUEL des coordonnées : seul un numéro vérifié reçoit un versement.
  let phoneHash: string | null = null;
  try {
    const numberEncrypted = await getUniversityPayoutNumberEncrypted(universityId);
    if (numberEncrypted === null) {
      return { status: "error", message: universityPayoutRefusalMessage("no_payout_details") };
    }
    phoneHash = hashPayoutPhone(decryptPayoutNumberWithEnv(numberEncrypted), process.env.PAYOUT_ENCRYPTION_KEY);
  } catch {
    phoneHash = null;
  }
  if (phoneHash === null) {
    console.warn(JSON.stringify({ code: "university_payout_phone_unreadable" }));
    return { status: "error", message: universityPayoutRefusalMessage("phone_not_verified") };
  }

  let result: Awaited<ReturnType<typeof recordUniversityPayout>>;
  try {
    result = await recordUniversityPayout({
      actorId: actor.id,
      universityId,
      amountXof: parsed.amountXof,
      operatorReference: parsed.operatorReference,
      transferredAt: parsed.transferredAt,
      phoneHash,
    });
  } catch {
    console.warn(JSON.stringify({ code: "university_payout_failed" }));
    return { status: "error", message: universityPayoutRefusalMessage(null) };
  }
  if (!result.ok) {
    console.warn(JSON.stringify({ code: "university_payout_refused", reason: result.reason }));
    return { status: "error", message: universityPayoutRefusalMessage(result.reason) };
  }

  revalidatePath("/versements");
  return { status: "success", message: "Versement enregistré." };
}
