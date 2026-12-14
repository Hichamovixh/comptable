/**
 * Messages d'erreur de l'authentification Supabase traduits pour l'utilisateur.
 * L'inscription ne révèle jamais si une adresse a déjà un compte (pas d'énumération) :
 * « User already registered » donne la même réponse qu'une inscription réussie.
 */
export type ErreurAuth = { code?: string; message?: string; status?: number } | null | undefined;

export const MESSAGE_INSCRIPTION_ENVOYEE =
  "Vérifiez votre boîte mail : si cette adresse n'a pas encore de compte, un lien d'activation vient de vous être envoyé. " +
  "Si vous avez déjà un compte, connectez-vous ou utilisez « Mot de passe oublié ».";

function correspond(e: NonNullable<ErreurAuth>, codes: string[], motif: RegExp): boolean {
  return (e.code !== undefined && codes.includes(e.code)) || motif.test(e.message ?? "");
}

function erreurCommune(e: NonNullable<ErreurAuth>): string | null {
  if (correspond(e, ["weak_password"], /password should|weak password/i)) {
    return "Mot de passe trop faible : 10 caractères minimum, évitez les mots de passe courants.";
  }
  if (e.status === 429 || correspond(e, ["over_email_send_rate_limit", "over_request_rate_limit", "over_sms_send_rate_limit"], /rate limit/i)) {
    return "Trop de tentatives : réessayez dans quelques minutes.";
  }
  return null;
}

/** Résultat d'une inscription en échec : { ok } (réponse neutre) ou { erreur } lisible. */
export function resultatInscription(e: NonNullable<ErreurAuth>): { ok: string } | { erreur: string } {
  if (correspond(e, ["user_already_exists", "email_exists", "identity_already_exists"], /already (registered|exists)/i)) {
    return { ok: MESSAGE_INSCRIPTION_ENVOYEE };
  }
  const commune = erreurCommune(e);
  if (commune) return { erreur: commune };
  if (correspond(e, ["email_address_invalid", "validation_failed"], /invalid.*email|email.*invalid/i)) return { erreur: "Email invalide" };
  if (correspond(e, ["signup_disabled", "email_provider_disabled"], /signups? not allowed|disabled/i)) {
    return { erreur: "Les inscriptions sont momentanément fermées : réessayez plus tard." };
  }
  return { erreur: "Inscription impossible pour le moment : réessayez dans quelques minutes." };
}

/** Changement de mot de passe en échec. */
export function messageMotDePasse(e: NonNullable<ErreurAuth>): string {
  if (correspond(e, ["same_password"], /different from the old/i)) return "Choisissez un mot de passe différent de l'actuel.";
  const commune = erreurCommune(e);
  if (commune) return commune;
  if (correspond(e, ["reauthentication_needed", "session_not_found", "session_expired"], /session|reauthenticat/i)) {
    return "Session expirée : reconnectez-vous puis recommencez.";
  }
  return "Changement impossible pour le moment : réessayez dans quelques minutes.";
}
