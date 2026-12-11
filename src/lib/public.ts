import "server-only";
import { createClient } from "./supabase/server";
import type { Client, Devis, Entreprise, Facture } from "./types";

export type DocumentPublic =
  | { type: "devis"; document: Devis & { reponse_le: string | null; reponse_par: string | null }; entreprise: Entreprise; client: Client; origine: null }
  | { type: "facture"; document: Facture; entreprise: Entreprise; client: Client; origine: { numero: string; date_emission: string } | null };

export async function lireDocumentPublic(jeton: string, compter: boolean): Promise<DocumentPublic | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(jeton)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("document_public", { p_jeton: jeton, p_compter: compter });
  if (error || !data) return null;
  return data as DocumentPublic;
}
