import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { texte } from "./auth";
import { codePays } from "./facturx/cii";
import { regimeSuggere } from "./tva-internationale";
import type { Ligne } from "./types";

export const NOUVEAU_CLIENT = "__nouveau";

/**
 * Renvoie l'id du client du formulaire. Si « nouveau client » est choisi, le crée
 * (ou réutilise un client existant de même SIREN) : il sera proposé ensuite partout.
 */
export async function resoudreClient(fd: FormData, supabase: SupabaseClient, entrepriseId: string): Promise<string> {
  const choix = texte(fd, "client_id", 36);
  if (choix && choix !== NOUVEAU_CLIENT) {
    // L'identifiant vient du formulaire : il doit désigner un client de l'entreprise courante
    // (sinon référence vers le client d'une autre entreprise de l'utilisateur, ou d'une entreprise tierce).
    const { data } = await supabase.from("clients").select("id").eq("id", choix).eq("entreprise_id", entrepriseId).maybeSingle();
    if (!data) throw new Error("Client introuvable");
    return choix;
  }
  if (choix !== NOUVEAU_CLIENT) throw new Error("Choisissez ou créez un client");

  const nom = texte(fd, "nc_nom", 200);
  if (!nom) throw new Error("Nouveau client : le nom est obligatoire");
  const siren = texte(fd, "nc_siren").replace(/\s/g, "");
  if (siren && !/^\d{9}$/.test(siren)) throw new Error("Nouveau client : SIREN à 9 chiffres ou vide");

  if (siren) {
    const { data } = await supabase.from("clients").select("id").eq("entreprise_id", entrepriseId).eq("siren", siren).maybeSingle();
    if (data) return (data as { id: string }).id;
  }
  const { data, error } = await supabase
    .from("clients")
    .insert({
      entreprise_id: entrepriseId,
      nom,
      siren,
      est_professionnel: fd.get("nc_particulier") !== "on",
      regime_tva: regimeSuggere(codePays(texte(fd, "nc_pays") || "France"), fd.get("nc_particulier") !== "on", texte(fd, "nature") === "biens" ? "biens" : "services"),
      tva_intra: texte(fd, "nc_tva_intra").replace(/\s/g, "").toUpperCase(),
      adresse: texte(fd, "nc_adresse"),
      code_postal: texte(fd, "nc_code_postal"),
      ville: texte(fd, "nc_ville"),
      pays: texte(fd, "nc_pays") || "France",
      email: texte(fd, "nc_email"),
    })
    .select("id")
    .single();
  if (error) throw new Error(`Nouveau client : ${error.message}`);
  return (data as { id: string }).id;
}

/** Ajoute les lignes au catalogue (sans bloquer l'enregistrement en cas d'échec). */
export async function memoriserArticles(supabase: SupabaseClient, entrepriseId: string, lignes: Ligne[]): Promise<void> {
  await supabase.rpc("memoriser_articles", { p_entreprise: entrepriseId, p_lignes: lignes });
}

/** Hors régime français (UE autoliquidation, intracommunautaire, export) : lignes forcées à 0 % de TVA. */
export async function appliquerRegimeClient(supabase: SupabaseClient, clientId: string, lignes: Ligne[]): Promise<Ligne[]> {
  const { data } = await supabase.from("clients").select("regime_tva").eq("id", clientId).maybeSingle();
  const regime = (data as { regime_tva?: string } | null)?.regime_tva ?? "france";
  return regime === "france" ? lignes : lignes.map((l) => ({ ...l, taux_tva: 0 }));
}
