"use server";

import { contexte } from "@/lib/auth";
import { rechercherEntreprises, type InfosEntreprise } from "@/lib/siren";
import type { Ligne } from "@/lib/types";

/** Recherche dans l'annuaire officiel des entreprises (nom, SIREN ou SIRET). */
export async function chercherAnnuaire(q: string): Promise<InfosEntreprise[]> {
  await contexte();
  return rechercherEntreprises(q.slice(0, 120));
}

/** Lignes de la dernière facture (sinon du dernier devis) du client. */
export async function reprendreLignes(clientId: string): Promise<Ligne[]> {
  const { supabase } = await contexte();
  if (!/^[0-9a-f-]{36}$/i.test(clientId)) return [];
  const { data, error } = await supabase.rpc("dernieres_lignes_client", { p_client: clientId });
  if (error || !Array.isArray(data)) return [];
  return data as Ligne[];
}
