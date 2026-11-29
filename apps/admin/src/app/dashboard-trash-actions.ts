"use server";

import { setUniversityDashboardHidden } from "@tablino/db";
import { revalidatePath } from "next/cache";
import { requireSuperAdminAccess } from "@/lib/authorization";

/** Corbeille du tableau de bord : retire (hidden=1) ou restaure (hidden=0) une université. Super admin seul. */
export async function setUniversityDashboardHiddenAction(formData: FormData): Promise<void> {
  const user = await requireSuperAdminAccess();
  const universityId = formData.get("universityId");
  const hidden = formData.get("hidden");
  if (typeof universityId !== "string" || (hidden !== "1" && hidden !== "0")) return;

  const result = await setUniversityDashboardHidden({ userId: user.id, universityId, hidden: hidden === "1" });
  if (!result.ok) {
    console.warn(JSON.stringify({ code: "dashboard_trash_refused", reason: result.reason }));
  }
  revalidatePath("/");
  revalidatePath("/corbeille");
}
