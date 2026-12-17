/**
 * Santé de l'installation (/api/sante) : logique pure, sans aucune valeur de variable dans le résultat.
 */

/**
 * Version du schéma attendue par ce code : numéro de la dernière migration qui redéfinit public.version_schema().
 * Chaque nouvelle migration qui change le schéma met à jour les deux (fonction SQL et constante).
 */
export const VERSION_SCHEMA_ATTENDUE = 28;

/** Variables sans lesquelles l'application ne fonctionne pas correctement en production. */
export const VARIABLES_OBLIGATOIRES = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_SITE_URL",
  "SUPABASE_SECRET_KEY",
  "CRON_SECRET",
] as const;

/** Modules facultatifs : configurés oui / non (toutes leurs variables présentes). */
export const MODULES_FACULTATIFS = {
  stripe: ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_SOLO", "STRIPE_PRICE_PRO"],
  emails: ["RESEND_API_KEY", "EMAIL_EXPEDITEUR"],
  lecture_justificatifs: ["ANTHROPIC_API_KEY"],
} as const;

type Env = Record<string, string | undefined>;

const presente = (env: Env, nom: string) => Boolean(env[nom]?.trim());

/** Présence (oui / non) de chaque variable obligatoire. Jamais la valeur. */
export function etatVariables(env: Env): Record<string, boolean> {
  return Object.fromEntries(VARIABLES_OBLIGATOIRES.map((n) => [n, presente(env, n)]));
}

export function etatModules(env: Env): Record<keyof typeof MODULES_FACULTATIFS, boolean> {
  return {
    stripe: MODULES_FACULTATIFS.stripe.every((n) => presente(env, n)),
    emails: MODULES_FACULTATIFS.emails.every((n) => presente(env, n)),
    lecture_justificatifs: MODULES_FACULTATIFS.lecture_justificatifs.every((n) => presente(env, n)),
  };
}

export type RapportSante = {
  statut: "ok" | "erreur";
  base: { joignable: boolean; version_schema: number | null; version_attendue: number; a_jour: boolean };
  variables: Record<string, boolean>;
  modules: Record<string, boolean>;
  problemes: string[];
};

export type EtatBase = { joignable: boolean; version: number | null; cause: string | null };

/** Rapport complet à partir de l'état de la base (joignable, version lue, cause lisible d'un échec, sans secret). */
export function rapportSante(env: Env, base: EtatBase): RapportSante {
  const variables = etatVariables(env);
  const problemes: string[] = [];
  for (const [nom, ok] of Object.entries(variables)) if (!ok) problemes.push(`Variable d'environnement manquante : ${nom}`);
  if (!base.joignable) problemes.push(`Base de données injoignable${base.cause ? ` : ${base.cause}` : ""}`);
  else if (base.version === null) problemes.push(`Version du schéma illisible${base.cause ? ` : ${base.cause}` : ""}`);
  else if (base.version < VERSION_SCHEMA_ATTENDUE) {
    problemes.push(`Migrations en retard : la base est en version ${base.version}, le code attend ${VERSION_SCHEMA_ATTENDUE} (appliquez les migrations suivantes)`);
  } else if (base.version > VERSION_SCHEMA_ATTENDUE) {
    problemes.push(`Base plus récente que le code (version ${base.version}, attendue ${VERSION_SCHEMA_ATTENDUE}) : redéployez la dernière version`);
  }
  return {
    statut: problemes.length === 0 ? "ok" : "erreur",
    base: { joignable: base.joignable, version_schema: base.version, version_attendue: VERSION_SCHEMA_ATTENDUE, a_jour: base.version === VERSION_SCHEMA_ATTENDUE },
    variables,
    modules: etatModules(env),
    problemes,
  };
}

/**
 * Interprète l'échec de l'appel à version_schema() sans rien divulguer : base joignable mais fonction absente
 * (migration 0022 non appliquée), clé refusée, serveur injoignable, ou cause générique.
 */
export function etatBaseDepuisErreur(message: string, code?: string): EtatBase {
  if (code === "PGRST202" || code === "42883" || /could not find the function|does not exist/i.test(message)) {
    return { joignable: true, version: null, cause: "fonction version_schema() absente : migrations jusqu'à 0022 non appliquées" };
  }
  if (/invalid api key|jwt|apikey|unauthorized|permission denied/i.test(message)) {
    return { joignable: false, version: null, cause: "clé refusée (vérifiez NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)" };
  }
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|timeout|abort/i.test(message)) {
    return { joignable: false, version: null, cause: "serveur Supabase injoignable (vérifiez NEXT_PUBLIC_SUPABASE_URL)" };
  }
  return { joignable: false, version: null, cause: "erreur inattendue" };
}
