"use server";

import { redirect } from "next/navigation";
import { executer } from "@/lib/action";
import { contexteEcriture, dateOuNull, nombre, texte } from "@/lib/auth";
import { parserLignes } from "@/lib/calc";
import { appliquerRegimeClient, memoriserArticles, resoudreClient } from "@/lib/clients-serveur";
import type { EtatAction } from "@/lib/types";

const FREQUENCES = ["mensuel", "trimestriel", "annuel"];
const NATURES = ["services", "biens", "mixte"];

function donneesModele(fd: FormData) {
  const frequence = texte(fd, "frequence");
  if (!FREQUENCES.includes(frequence)) throw new Error("Fréquence invalide");
  const nature = texte(fd, "nature") || "services";
  if (!NATURES.includes(nature)) throw new Error("Nature invalide");
  const jour = Math.round(nombre(fd, "jour"));
  if (jour < 1 || jour > 28) throw new Error("Jour de facturation entre 1 et 28");
  const prochaine = dateOuNull(fd, "prochaine_date");
  if (!prochaine) throw new Error("Date de la prochaine facture requise");
  const fin = dateOuNull(fd, "fin");
  if (fin && fin < prochaine) throw new Error("La date de fin doit suivre la prochaine facture");
  return {
    nom: texte(fd, "nom", 120),
    objet: texte(fd, "objet"),
    nature,
    notes: texte(fd, "notes", 2000),
    frequence,
    jour,
    prochaine_date: prochaine,
    fin,
    emettre_auto: fd.get("emettre_auto") === "on",
    envoyer_auto: fd.get("emettre_auto") === "on" && fd.get("envoyer_auto") === "on",
    lignes: parserLignes(fd.get("lignes")),
  };
}

export async function creerModele(_: EtatAction, fd: FormData): Promise<EtatAction> {
  let id = "";
  const res = await executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const donnees = donneesModele(fd);
    const client_id = await resoudreClient(fd, supabase, entreprise.id);
    donnees.lignes = await appliquerRegimeClient(supabase, client_id, donnees.lignes);
    const { data, error } = await supabase
      .from("modeles_recurrents")
      .insert({ ...donnees, client_id, entreprise_id: entreprise.id })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    id = (data as { id: string }).id;
    await memoriserArticles(supabase, entreprise.id, donnees.lignes);
  });
  if (res.erreur) return res;
  redirect(`/factures/recurrentes/${id}`);
}

export async function modifierModele(id: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const donnees = donneesModele(fd);
    const client_id = await resoudreClient(fd, supabase, entreprise.id);
    donnees.lignes = await appliquerRegimeClient(supabase, client_id, donnees.lignes);
    const { error } = await supabase
      .from("modeles_recurrents")
      .update({ ...donnees, client_id, derniere_erreur: null })
      .eq("id", id)
      .eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.message);
  });
}

export async function basculerModele(id: string, actif: boolean): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { error } = await supabase.from("modeles_recurrents").update({ actif }).eq("id", id).eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.message);
    return { ok: actif ? "Facturation reprise" : "Facturation suspendue" };
  });
}

export async function supprimerModele(id: string): Promise<EtatAction> {
  const res = await executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { error } = await supabase.from("modeles_recurrents").delete().eq("id", id).eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.message);
  });
  if (res.erreur) return res;
  redirect("/factures/recurrentes");
}

export async function genererMaintenant(id: string): Promise<EtatAction> {
  let facture = "";
  const res = await executer(async () => {
    const { supabase } = await contexteEcriture();
    const { data, error } = await supabase.rpc("generer_modele_maintenant", { p_modele: id });
    if (error) throw new Error(error.message);
    facture = String(data);
  });
  if (res.erreur) return res;
  redirect(`/factures/${facture}`);
}

/** « Rendre récurrente » : modèle mensuel pré-rempli depuis une facture, premier envoi le mois suivant. */
export async function creerModeleDepuisFacture(factureId: string): Promise<EtatAction> {
  let id = "";
  const res = await executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { data: f, error: e1 } = await supabase
      .from("factures")
      .select("client_id, objet, nature, lignes, notes, date_emission")
      .eq("id", factureId)
      .eq("entreprise_id", entreprise.id)
      .single();
    if (e1 || !f) throw new Error("Facture introuvable");
    const base = new Date();
    const jour = Math.min(28, Number(String(f.date_emission ?? "").slice(8, 10)) || 1);
    const prochaine = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, jour)).toISOString().slice(0, 10);
    const { data, error } = await supabase
      .from("modeles_recurrents")
      .insert({
        entreprise_id: entreprise.id,
        client_id: f.client_id,
        nom: f.objet || "Facturation mensuelle",
        objet: f.objet ? `${f.objet} — {periode}` : "{periode}",
        nature: f.nature,
        lignes: f.lignes,
        notes: f.notes,
        frequence: "mensuel",
        jour,
        prochaine_date: prochaine,
        emettre_auto: true,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    id = (data as { id: string }).id;
  });
  if (res.erreur) return res;
  redirect(`/factures/recurrentes/${id}`);
}
