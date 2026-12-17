"use server";

import { redirect } from "next/navigation";
import { executer } from "@/lib/action";
import { contexteEcriture, dateOuNull, nombre, texte } from "@/lib/auth";
import { parserLignes } from "@/lib/calc";
import { appliquerRegimeClient, memoriserArticles, resoudreClient } from "@/lib/clients-serveur";
import { aujourdhui } from "@/lib/format";
import { modeReglementValide, validerEscompte } from "@/lib/identite";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { EtatAction, Nature } from "@/lib/types";

const NATURES: Nature[] = ["services", "biens", "mixte"];
const MODES = ["virement", "cb", "cheque", "especes", "prelevement", "compensation", "autre"];

function donneesFacture(fd: FormData) {
  const nature = (texte(fd, "nature") || "services") as Nature;
  if (!NATURES.includes(nature)) throw new Error("Nature invalide");
  return {
    nature,
    objet: texte(fd, "objet"),
    date_prestation: texte(fd, "date_prestation", 100),
    date_echeance: dateOuNull(fd, "date_echeance"),
    notes: texte(fd, "notes", 2000),
    lignes: parserLignes(fd.get("lignes")),
    texte_intro: texte(fd, "texte_intro", 2000),
    texte_conclusion: texte(fd, "texte_conclusion", 2000),
    ...validerEscompte(nombre(fd, "escompte_taux"), nombre(fd, "escompte_jours")),
    mode_reglement: modeReglementValide(texte(fd, "mode_reglement", 20)),
  };
}

/** Compte dont l'IBAN figure sur la facture (champ présent seulement s'il y a plusieurs comptes) ; vide = compte par défaut. */
async function enregistrerCompteFacture(supabase: SupabaseClient, entrepriseId: string, factureId: string, fd: FormData) {
  if (!fd.has("compte_bancaire_id")) return;
  const compte = texte(fd, "compte_bancaire_id", 36);
  const requete = compte
    ? supabase.from("factures_compte_bancaire").upsert({ facture_id: factureId, entreprise_id: entrepriseId, compte_bancaire_id: compte }, { onConflict: "facture_id" })
    : supabase.from("factures_compte_bancaire").delete().eq("facture_id", factureId).eq("entreprise_id", entrepriseId);
  const { error } = await requete;
  if (error) throw new Error(error.message);
}

async function versFacture(fn: () => Promise<string>): Promise<EtatAction> {
  let id = "";
  const res = await executer(async () => {
    id = await fn();
  });
  if (res.erreur) return res;
  redirect(`/factures/${id}`);
}

export async function creerFacture(_: EtatAction, fd: FormData): Promise<EtatAction> {
  return versFacture(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const donnees = donneesFacture(fd);
    const client_id = await resoudreClient(fd, supabase, entreprise.id);
    donnees.lignes = await appliquerRegimeClient(supabase, client_id, donnees.lignes);
    const { data, error } = await supabase
      .from("factures")
      .insert({ ...donnees, client_id, entreprise_id: entreprise.id })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    const id = (data as { id: string }).id;
    await enregistrerCompteFacture(supabase, entreprise.id, id, fd);
    await memoriserArticles(supabase, entreprise.id, donnees.lignes);
    return id;
  });
}

export async function modifierFacture(id: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const donnees = donneesFacture(fd);
    const client_id = await resoudreClient(fd, supabase, entreprise.id);
    donnees.lignes = await appliquerRegimeClient(supabase, client_id, donnees.lignes);
    const { data, error } = await supabase
      .from("factures")
      .update({ ...donnees, client_id })
      .eq("id", id)
      .eq("entreprise_id", entreprise.id)
      .eq("statut", "brouillon")
      .select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("Facture introuvable ou déjà émise : modification impossible (faites un avoir)");
    await enregistrerCompteFacture(supabase, entreprise.id, id, fd);
    await memoriserArticles(supabase, entreprise.id, donnees.lignes);
  });
}

export async function emettreFacture(id: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase } = await contexteEcriture();
    const date = dateOuNull(fd, "date_emission") ?? aujourdhui();
    const { error } = await supabase.rpc("emettre_facture", { p_facture_id: id, p_date: date });
    if (error) throw new Error(error.message);
    return { ok: "Facture émise" };
  });
}

export async function supprimerBrouillon(id: string): Promise<EtatAction> {
  const res = await executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { error } = await supabase.from("factures").delete().eq("id", id).eq("entreprise_id", entreprise.id).eq("statut", "brouillon");
    if (error) throw new Error(error.message);
  });
  if (res.erreur) return res;
  redirect("/factures");
}

export async function creerAvoir(id: string): Promise<EtatAction> {
  return versFacture(async () => {
    const { supabase } = await contexteEcriture();
    const { data, error } = await supabase.rpc("creer_avoir", { p_facture_id: id });
    if (error) throw new Error(error.message);
    return String(data);
  });
}

export async function dupliquerFacture(id: string): Promise<EtatAction> {
  return versFacture(async () => {
    const { supabase } = await contexteEcriture();
    const { data, error } = await supabase.rpc("dupliquer_facture", { p_facture_id: id });
    if (error) throw new Error(error.message);
    return String(data);
  });
}

export async function ajouterPaiement(factureId: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const mode = texte(fd, "mode") || "virement";
    if (!MODES.includes(mode)) throw new Error("Mode invalide");
    const montant = nombre(fd, "montant");
    if (montant <= 0) throw new Error("Montant positif requis");
    // Compte encaissé : choisi (plusieurs comptes), sinon compte par défaut (attribué par la base)
    const compte = texte(fd, "compte_bancaire_id", 36);
    const { error } = await supabase.from("paiements").insert({
      ...(compte ? { compte_bancaire_id: compte } : {}),
      entreprise_id: entreprise.id,
      facture_id: factureId,
      montant,
      mode,
      date_paiement: dateOuNull(fd, "date_paiement") ?? aujourdhui(),
      reference: texte(fd, "reference"),
    });
    if (error) throw new Error(error.message);
    return { ok: "Encaissement enregistré" };
  });
}

export async function supprimerPaiement(id: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { error } = await supabase.from("paiements").delete().eq("id", id).eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.message);
  });
}
