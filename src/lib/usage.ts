import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Actions plafonnées par entreprise et par jour. Les plafonds sont centralisés en base
 * (table limites_usage, migration 0017 : emails 100, lectures de justificatifs 100,
 * liens de partage 200, imports bancaires 30 ; transmissions à la plateforme agréée 300, migration 0020) et appliqués atomiquement par consommer_usage.
 * Les liens de partage sont décomptés en base à leur création (déclencheur partages_garde), les imports CSV et la
 * reprise de balance dans leurs fonctions SQL (import_csv, 50 par jour, migration 0023).
 * Pendant l'essai, emails et lectures de justificatifs ont en plus un plafond commun à toutes les entreprises en
 * essai créées par le même compte (limites_usage.par_jour_essai, 20 par jour, migration 0023).
 */
export type ActionLimitee = "email" | "lecture_justificatif" | "import_bancaire" | "transmission_pa";

/**
 * Consomme le quota AVANT l'action coûteuse. En cas de dépassement, lève une erreur au
 * message lisible (« Limite quotidienne atteinte : … ») et rien n'est consommé.
 * `supabase` : la session de l'utilisateur (contrôle d'accès en écriture dans la fonction SQL).
 */
export async function consommerUsage(supabase: Pick<SupabaseClient, "rpc">, entrepriseId: string, action: ActionLimitee, nombre = 1): Promise<void> {
  const { error } = await supabase.rpc("consommer_usage", { p_entreprise: entrepriseId, p_action: action, p_nombre: nombre });
  if (error) throw new Error(error.message);
}

/** Variante serveur (tâche quotidienne, client à clé secrète) : mêmes plafonds, sans session. */
export async function consommerUsageServeur(admin: Pick<SupabaseClient, "rpc">, entrepriseId: string, action: ActionLimitee, nombre = 1): Promise<void> {
  const { error } = await admin.rpc("_consommer_usage", { p_entreprise: entrepriseId, p_action: action, p_nombre: nombre });
  if (error) throw new Error(error.message);
}
