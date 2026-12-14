import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";

/** Vrai si la clé secrète est configurée (sinon : installation de test, fonctions serveur désactivées). */
export function cleSecreteConfiguree(): boolean {
  return Boolean(process.env.SUPABASE_SECRET_KEY);
}

/**
 * Client à clé secrète : contourne la RLS. Réservé aux traitements serveur
 * (webhook Stripe, tâche quotidienne, archivage Factur-X) et toujours APRÈS
 * un contrôle d'accès fait avec la session de l'utilisateur.
 */
export function supabaseAdmin() {
  const { url } = supabaseEnv();
  const cle = process.env.SUPABASE_SECRET_KEY;
  if (!cle) throw new Error("SUPABASE_SECRET_KEY manquante (Project Settings → API → secret key)");
  return createClient(url, cle, { auth: { persistSession: false, autoRefreshToken: false } });
}
