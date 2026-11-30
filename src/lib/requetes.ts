import "server-only";
import { contexte } from "./auth";
import type { Client } from "./types";

export async function listerClients(): Promise<Client[]> {
  const { supabase, entreprise } = await contexte();
  const { data, error } = await supabase.from("clients").select("*").eq("entreprise_id", entreprise.id).order("nom");
  if (error) throw new Error(error.message);
  return (data ?? []) as Client[];
}

export async function listerArticles(): Promise<{ designation: string; unite: string; prix_unitaire_ht: number; taux_tva: number }[]> {
  const { supabase, entreprise } = await contexte();
  const { data } = await supabase
    .from("articles")
    .select("designation, unite, prix_unitaire_ht, taux_tva")
    .eq("entreprise_id", entreprise.id)
    .order("utilisations", { ascending: false })
    .order("dernier_usage", { ascending: false })
    .limit(300);
  return ((data ?? []) as { designation: string; unite: string; prix_unitaire_ht: number; taux_tva: number }[]).map((a) => ({
    ...a,
    prix_unitaire_ht: Number(a.prix_unitaire_ht),
    taux_tva: Number(a.taux_tva),
  }));
}
