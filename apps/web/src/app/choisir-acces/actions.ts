"use server";

import { startTrial } from "@tablino/db";
import { forbidden } from "next/navigation";
import { requireStudentSession } from "@/lib/authorization";

type TrialActionState = { message: string | null; redirectTo?: "/" };

export async function startTrialAction(
  _previousState: TrialActionState,
  _formData: FormData,
): Promise<TrialActionState> {
  const user = await requireStudentSession();
  if (user.universityId === null) forbidden();

  const result = await startTrial(user.universityId, user.id);
  if (result.ok) {
    // Pas de revalidatePath : il re-rendrait la page avant la redirection et démonterait
    // TrialForm (useEffect jamais exécuté). window.location.assign recharge tout.
    return { message: null, redirectTo: "/" };
  }

  switch (result.reason) {
    case "not_found":
      return { message: "Compte introuvable." };
    case "revoked":
      return { message: "Accès retiré." };
    case "trial_already_used":
      return { message: "Essai déjà utilisé. Les formules payantes arrivent bientôt." };
    case "already_subscribed":
      return { message: "Abonnement déjà actif." };
  }
}
