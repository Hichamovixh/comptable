"use server";

import { redirect } from "next/navigation";
import { executer } from "@/lib/action";
import { contexteEcriture, dateOuNull, nombre, texte } from "@/lib/auth";
import { parserLignes } from "@/lib/calc";
import { appliquerRegimeClient, memoriserArticles, resoudreClient } from "@/lib/clients-serveur";
import { aujourdhui } from "@/lib/format";
import type { EtatAction, StatutDevis } from "@/lib/types";

const STATUTS: StatutDevis[] = ["brouillon", "envoye", "accepte", "refuse"];

function donneesDevis(fd: FormData) {
  const statut = (texte(fd, "statut") || "brouillon") as StatutDevis;
  if (!STATUTS.includes(statut)) throw new Error("Statut invalide");
  return {
    date_devis: dateOuNull(fd, "date_devis") ?? aujourdhui(),
    validite_jours: Math.round(nombre(fd, "validite_jours")),
    objet: texte(fd, "objet"),
    notes: texte(fd, "notes", 2000),
    texte_intro: texte(fd, "texte_intro", 2000),
    texte_conclusion: texte(fd, "texte_conclusion", 2000),
    statut,
    lignes: parserLignes(fd.get("lignes")),
  };
}

export async function creerDevis(_: EtatAction, fd: FormData): Promise<EtatAction> {
  let id = "";
  const res = await executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const donnees = donneesDevis(fd);
    const client_id = await resoudreClient(fd, supabase, entreprise.id);
    donnees.lignes = await appliquerRegimeClient(supabase, client_id, donnees.lignes);
    const { data, error } = await supabase.from("devis").insert({ ...donnees, client_id, entreprise_id: entreprise.id }).select("id").single();
    if (error) throw new Error(error.message);
    id = (data as { id: string }).id;
    await memoriserArticles(supabase, entreprise.id, donnees.lignes);
  });
  if (res.erreur) return res;
  redirect(`/devis/${id}`);
}

export async function modifierDevis(id: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const donnees = donneesDevis(fd);
    const client_id = await resoudreClient(fd, supabase, entreprise.id);
    donnees.lignes = await appliquerRegimeClient(supabase, client_id, donnees.lignes);
    const { data, error } = await supabase
      .from("devis")
      .update({ ...donnees, client_id, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("entreprise_id", entreprise.id)
      .is("facture_id", null)
      .select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("Devis introuvable ou déjà converti en facture : modification impossible (dupliquez-le)");
    await memoriserArticles(supabase, entreprise.id, donnees.lignes);
  });
}

export async function convertirDevis(id: string): Promise<EtatAction> {
  let factureId = "";
  const res = await executer(async () => {
    const { supabase } = await contexteEcriture();
    const { data, error } = await supabase.rpc("convertir_devis", { p_devis_id: id });
    if (error) throw new Error(error.message);
    factureId = String(data);
  });
  if (res.erreur) return res;
  redirect(`/factures/${factureId}`);
}

export async function supprimerDevis(id: string): Promise<EtatAction> {
  const res = await executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { error } = await supabase.from("devis").delete().eq("id", id).eq("entreprise_id", entreprise.id).is("facture_id", null);
    if (error) throw new Error(error.message);
  });
  if (res.erreur) return res;
  redirect("/devis");
}

export async function dupliquerDevis(id: string): Promise<EtatAction> {
  let nouveau = "";
  const res = await executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { data: d, error: e1 } = await supabase
      .from("devis")
      .select("client_id, objet, lignes, notes, validite_jours, texte_intro, texte_conclusion")
      .eq("id", id)
      .eq("entreprise_id", entreprise.id)
      .single();
    if (e1 || !d) throw new Error("Devis introuvable");
    const { data, error } = await supabase
      .from("devis")
      .insert({ ...d, entreprise_id: entreprise.id, date_devis: aujourdhui(), statut: "brouillon" })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    nouveau = (data as { id: string }).id;
  });
  if (res.erreur) return res;
  redirect(`/devis/${nouveau}`);
}

export async function creerAcompte(devisId: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  let facture = "";
  const res = await executer(async () => {
    const { supabase } = await contexteEcriture();
    const pourcentage = nombre(fd, "pourcentage");
    const { data, error } = await supabase.rpc("creer_acompte", { p_devis: devisId, p_pourcentage: pourcentage });
    if (error) throw new Error(error.message);
    facture = String(data);
  });
  if (res.erreur) return res;
  redirect(`/factures/${facture}`);
}
