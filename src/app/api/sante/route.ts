import { createClient } from "@supabase/supabase-js";
import { NextResponse, connection } from "next/server";
import { etatBaseDepuisErreur, rapportSante, type EtatBase } from "@/lib/sante";

/**
 * Santé de l'installation, publique et sans authentification : base joignable, version du schéma,
 * variables obligatoires présentes oui / non. Aucune valeur de variable ni donnée d'entreprise n'est renvoyée.
 * 200 si tout va bien, 503 sinon (utilisable par une sonde de disponibilité et par npm run verifier:prod).
 */
async function etatBase(): Promise<EtatBase> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const cle = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !cle) return { joignable: false, version: null, cause: "URL ou clé publishable Supabase absente" };
  try {
    const supabase = createClient(url, cle, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: (entree, options) => fetch(entree, { ...options, signal: AbortSignal.timeout(5000), cache: "no-store" }) },
    });
    const { data, error } = await supabase.rpc("version_schema");
    if (error) return etatBaseDepuisErreur(error.message, error.code);
    return typeof data === "number" ? { joignable: true, version: data, cause: null } : { joignable: true, version: null, cause: "réponse inattendue" };
  } catch (e) {
    return etatBaseDepuisErreur(e instanceof Error ? e.message : String(e));
  }
}

export async function GET() {
  await connection();
  const rapport = rapportSante(process.env, await etatBase());
  return NextResponse.json(
    { ...rapport, horodatage: new Date().toISOString() },
    { status: rapport.statut === "ok" ? 200 : 503, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } },
  );
}
