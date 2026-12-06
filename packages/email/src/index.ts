function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Nom affiché dans la boîte de réception, quelle que soit l'adresse d'envoi.
const SENDER_NAME = "MyTablino";

async function sendBrevoEmail({
  to,
  subject,
  htmlContent,
  textContent,
}: {
  to: string;
  subject: string;
  htmlContent: string;
  textContent: string;
}): Promise<void> {
  const apiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.BREVO_SENDER_EMAIL;
  if (!apiKey?.trim() || !senderEmail?.trim()) {
    throw new Error("Envoi d'email non configuré.");
  }

  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": apiKey,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      sender: { email: senderEmail, name: SENDER_NAME },
      to: [{ email: to }],
      subject,
      htmlContent,
      textContent,
    }),
  });

  if (!response.ok) {
    const error = Object.assign(new Error("Échec de l'envoi de l'email."), {
      status: response.status,
    });
    throw error;
  }
}

export async function sendVerificationEmail(to: string, code: string): Promise<void> {
  return sendBrevoEmail({
    to,
    subject: "Code de vérification MyTablino",
    htmlContent: "<p>Votre code de vérification MyTablino est : <strong>" + code
      + "</strong>.</p><p>Ce code est valable 10 minutes.</p>",
    textContent: "Votre code de vérification MyTablino est : " + code
      + ". Ce code est valable 10 minutes.",
  });
}

export async function sendPasswordResetEmail(to: string, code: string): Promise<void> {
  return sendBrevoEmail({
    to,
    subject: "Réinitialisation de votre mot de passe MyTablino",
    htmlContent: "<p>Votre code de réinitialisation de mot de passe MyTablino est : <strong>" + code
      + "</strong>.</p><p>Ce code est valable 10 minutes. Si vous n&rsquo;êtes pas à l&rsquo;origine de cette demande, ignorez cet e-mail.</p>",
    textContent: "Votre code de réinitialisation de mot de passe MyTablino est : " + code
      + ". Ce code est valable 10 minutes. Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.",
  });
}

export async function sendUniversityApprovalAlertEmail(
  to: string,
  university: { name: string; acronym?: string | null },
  approvalsUrl?: string | null,
): Promise<void> {
  const safeName = escapeHtml(university.name.trim());
  const safeAcronym = university.acronym?.trim() ? escapeHtml(university.acronym.trim()) : null;
  const displayName = safeAcronym ? `${safeName} (${safeAcronym})` : safeName;
  const textDisplayName = university.acronym?.trim()
    ? `${university.name.trim()} (${university.acronym.trim()})`
    : university.name.trim();

  const trimmedUrl = approvalsUrl?.trim();
  const safeUrl = trimmedUrl ? escapeHtml(trimmedUrl) : null;

  const htmlAction = safeUrl
    ? `<p><a href="${safeUrl}">Examiner et valider la demande</a></p>`
    : `<p>Veuillez vous connecter à la console d'administration pour examiner et valider cette demande.</p>`;
  const textAction = trimmedUrl
    ? `Lien d'accès : ${trimmedUrl}`
    : `Veuillez vous connecter à la console d'administration pour examiner et valider cette demande.`;

  return sendBrevoEmail({
    to,
    subject: "Nouvelle université à valider",
    htmlContent: `<p>Une nouvelle université est en attente de validation : <strong>${displayName}</strong>.</p>${htmlAction}`,
    textContent: `Une nouvelle université est en attente de validation : ${textDisplayName}.\n${textAction}`,
  });
}

export async function sendUniversityApprovedEmail(
  to: string,
  universityName: string,
): Promise<void> {
  const safeName = escapeHtml(universityName.trim());
  const textName = universityName.trim();

  return sendBrevoEmail({
    to,
    subject: "Votre université a été validée",
    htmlContent: `<p>Votre université <strong>${safeName}</strong> a été validée par l'administrateur.</p><p>Vous pouvez dès à présent vous connecter pour poursuivre la configuration de votre établissement.</p>`,
    textContent: `Votre université ${textName} a été validée par l'administrateur.\nVous pouvez dès à présent vous connecter pour poursuivre la configuration de votre établissement.`,
  });
}

/** Alerte du siège : une université sans WhatsApp demande la vérification de son numéro (accord du 04/12). Le numéro n'est jamais dans l'e-mail. */
export async function sendPayoutPhoneManualRequestAlertEmail(
  to: string,
  university: { name: string; acronym?: string | null },
  approvalsUrl?: string | null,
): Promise<void> {
  const name = university.name.trim();
  const acronym = university.acronym?.trim() || null;
  const textDisplayName = acronym ? `${name} (${acronym})` : name;
  const displayName = escapeHtml(textDisplayName);
  const trimmedUrl = approvalsUrl?.trim() || null;

  const htmlAction = trimmedUrl
    ? `<p><a href="${escapeHtml(trimmedUrl)}">Ouvrir les validations</a></p>`
    : "<p>Connectez-vous à la console du siège, page Validations.</p>";
  const textAction = trimmedUrl
    ? `Lien d'accès : ${trimmedUrl}`
    : "Connectez-vous à la console du siège, page Validations.";

  return sendBrevoEmail({
    to,
    subject: "Numéro Mobile Money à vérifier",
    htmlContent: `<p><strong>${displayName}</strong> n'a pas WhatsApp sur son numéro Mobile Money et demande une vérification par le siège.</p><p>Faites un dépôt test sur le numéro affiché dans Validations, puis validez ou refusez la demande.</p>${htmlAction}`,
    textContent: `${textDisplayName} n'a pas WhatsApp sur son numéro Mobile Money et demande une vérification par le siège.\nFaites un dépôt test sur le numéro affiché dans Validations, puis validez ou refusez la demande.\n${textAction}`,
  });
}

/** L'université apprend que le siège a vérifié son numéro (partenariat en attente ou université active). */
export async function sendPayoutPhoneVerifiedEmail(
  to: string,
  universityName: string,
): Promise<void> {
  const textName = universityName.trim();
  const safeName = escapeHtml(textName);

  return sendBrevoEmail({
    to,
    subject: "Votre numéro Mobile Money a été vérifié",
    htmlContent: `<p>Le siège MyTablino a vérifié le numéro Mobile Money de <strong>${safeName}</strong>.</p><p>Votre part des abonnements sera versée sur ce numéro. Si votre partenariat n'est pas encore finalisé, vous pouvez maintenant accepter les conditions de publication depuis votre Espace Établissement.</p>`,
    textContent: `Le siège MyTablino a vérifié le numéro Mobile Money de ${textName}.\nVotre part des abonnements sera versée sur ce numéro. Si votre partenariat n'est pas encore finalisé, vous pouvez maintenant accepter les conditions de publication depuis votre Espace Établissement.`,
  });
}

export async function sendAdminInvitationEmail(
  to: string,
  invitationUrl: string,
  expiresAt: Date,
  role: "super_admin_editor" | "super_admin_lector",
): Promise<void> {
  const safeUrl = escapeHtml(invitationUrl);
  const expiry = new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(expiresAt);
  const roleLabels = {
    super_admin_editor: "Éditeur super administrateur",
    super_admin_lector: "Lecteur super administrateur",
  } as const;
  if (role !== "super_admin_editor" && role !== "super_admin_lector") {
    throw new Error("Rôle d’invitation invalide.");
  }
  const roleLabel = roleLabels[role];

  return sendBrevoEmail({
    to,
    subject: "Invitation à rejoindre l'administration MyTablino",
    htmlContent: `<p>Vous avez été invité à rejoindre l'administration MyTablino comme ${roleLabel}.</p><p><a href="${safeUrl}">Accepter l'invitation</a></p><p>Ce lien ne peut être utilisé qu'une seule fois.</p><p>Ce lien expire le ${escapeHtml(expiry)} (UTC).</p><p>Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.</p>`,
    textContent: `Vous avez été invité à rejoindre l'administration MyTablino comme ${roleLabel}.\n\nAccepter l'invitation : ${invitationUrl}\n\nCe lien ne peut être utilisé qu'une seule fois.\n\nCe lien expire le ${expiry} (UTC). Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.`,
  });
}

export async function sendAdminInvitationCodeEmail(
  to: string,
  code: string,
): Promise<void> {
  return sendBrevoEmail({
    to,
    subject: "Code de confirmation de votre invitation MyTablino",
    htmlContent: `<p>Votre code de confirmation est : <strong>${escapeHtml(code)}</strong>.</p><p>Ce code est valable 10 minutes.</p>`,
    textContent: `Votre code de confirmation est : ${code}. Ce code est valable 10 minutes.`,
  });
}

export async function sendAdminInvitationAlertEmail(
  to: string,
  invitation: {
    inviterEmail: string;
    invitedEmail: string;
    role: "super_admin_editor" | "super_admin_lector";
    invitedAt: Date;
  },
): Promise<void> {
  const roleLabels = {
    super_admin_editor: "Éditeur super administrateur",
    super_admin_lector: "Lecteur super administrateur",
  } as const;
  if (invitation.role !== "super_admin_editor" && invitation.role !== "super_admin_lector") {
    throw new Error("Rôle d’invitation invalide.");
  }
  const roleLabel = roleLabels[invitation.role];
  const inviterEmail = escapeHtml(invitation.inviterEmail);
  const invitedEmail = escapeHtml(invitation.invitedEmail);
  const createdAt = new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(invitation.invitedAt);

  return sendBrevoEmail({
    to,
    subject: "Nouvelle invitation d’administration MyTablino",
    htmlContent: `<p>${inviterEmail} a invité ${invitedEmail} comme ${roleLabel} le ${escapeHtml(createdAt)} (UTC).</p>`,
    textContent: `${invitation.inviterEmail} a invité ${invitation.invitedEmail} comme ${roleLabel} le ${createdAt} (UTC).`,
  });
}

export async function sendAdminRevocationAlertEmail(
  to: string,
  revocation: {
    revokerEmail: string;
    revokedEmail: string;
    role: "super_admin_editor" | "super_admin_lector";
    revokedAt: Date;
  },
): Promise<void> {
  const roleLabels = {
    super_admin_editor: "Éditeur super administrateur",
    super_admin_lector: "Lecteur super administrateur",
  } as const;
  if (revocation.role !== "super_admin_editor" && revocation.role !== "super_admin_lector") {
    throw new Error("Rôle de révocation invalide.");
  }
  const roleLabel = roleLabels[revocation.role];
  const revokerEmail = escapeHtml(revocation.revokerEmail);
  const revokedEmail = escapeHtml(revocation.revokedEmail);
  const revokedAt = new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(revocation.revokedAt);

  return sendBrevoEmail({
    to,
    subject: "Révocation d'un compte d'administration MyTablino",
    htmlContent: `<p>${revokerEmail} a révoqué le compte ${revokedEmail} (${roleLabel}) le ${escapeHtml(revokedAt)} (UTC).</p>`,
    textContent: `${revocation.revokerEmail} a révoqué le compte ${revocation.revokedEmail} (${roleLabel}) le ${revokedAt} (UTC).`,
  });
}
