import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";

/**
 * Client à clé secrète : contourne la RLS. Réservé au webhook Stripe et à la
 * fonction maj_abonnement. Ne jamais l'utiliser pour lire des données métier.
 */
export function supabaseAdmin() {
  const { url } = supabaseEnv();
  const cle = process.env.SUPABASE_SECRET_KEY;
  if (!cle) throw new Error("SUPABASE_SECRET_KEY manquante (Project Settings → API → secret key)");
  return createClient(url, cle, { auth: { persistSession: false, autoRefreshToken: false } });
}
