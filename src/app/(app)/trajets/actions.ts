"use server";

import { executer } from "@/lib/action";
import { contexteEcriture, dateOuNull, nombre, texte } from "@/lib/auth";
import { indemnitePeriode } from "@/lib/bareme-km";
import type { EtatAction } from "@/lib/types";

export async function ajouterVehicule(_: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const cv = Math.round(nombre(fd, "puissance_cv"));
    if (cv < 1 || cv > 50) throw new Error("Puissance fiscale invalide");
    const { error } = await supabase.from("vehicules").insert({
      entreprise_id: entreprise.id,
      nom: texte(fd, "nom", 80),
      puissance_cv: cv,
      electrique: fd.get("electrique") === "on",
      proprietaire: texte(fd, "proprietaire", 120),
    });
    if (error) throw new Error(error.message);
    return { ok: "Véhicule ajouté" };
  });
}

export async function ajouterTrajet(_: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const date = dateOuNull(fd, "date_trajet");
    if (!date) throw new Error("Date requise");
    let km = nombre(fd, "km");
    if (fd.get("aller_retour") === "on") km *= 2;
    if (!(km > 0)) throw new Error("Distance positive requise");
    const { error } = await supabase.from("trajets").insert({
      entreprise_id: entreprise.id,
      vehicule_id: texte(fd, "vehicule_id", 36),
      date_trajet: date,
      depart: texte(fd, "depart", 120),
      arrivee: texte(fd, "arrivee", 120),
      motif: texte(fd, "motif", 200),
      km: Math.round(km * 10) / 10,
    });
    if (error) throw new Error(error.message);
    return { ok: `Trajet enregistré (${Math.round(km * 10) / 10} km)` };
  });
}

export async function supprimerTrajet(id: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { error } = await supabase.from("trajets").delete().eq("id", id).eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.message);
  });
}

/** Note d'IK d'un véhicule sur une période : barème progressif sur l'année civile. */
export async function genererNote(vehiculeId: string, debut: string, fin: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { data: v } = await supabase.from("vehicules").select("nom, puissance_cv, electrique").eq("id", vehiculeId).eq("entreprise_id", entreprise.id).single();
    if (!v) throw new Error("Véhicule introuvable");
    const annee = debut.slice(0, 4);
    const { data: t, error } = await supabase
      .from("trajets")
      .select("km, date_trajet, note_depense_id")
      .eq("vehicule_id", vehiculeId)
      .gte("date_trajet", `${annee}-01-01`)
      .lte("date_trajet", fin);
    if (error) throw new Error(error.message);
    const trajets = (t ?? []) as { km: number; date_trajet: string; note_depense_id: string | null }[];
    const kmAvant = trajets.filter((x) => x.date_trajet < debut).reduce((s, x) => s + Number(x.km), 0);
    const kmPeriode = trajets.filter((x) => x.date_trajet >= debut && !x.note_depense_id).reduce((s, x) => s + Number(x.km), 0);
    const vh = v as { nom: string; puissance_cv: number; electrique: boolean };
    const montant = indemnitePeriode(kmAvant, kmPeriode, vh.puissance_cv, vh.electrique);
    const libelle = `Indemnités kilométriques ${debut.slice(5, 7)}/${annee} — ${vh.nom} (${kmPeriode} km, ${vh.puissance_cv} CV${vh.electrique ? ", électrique" : ""})`;
    const { error: e2 } = await supabase.rpc("enregistrer_note_ik", {
      p_vehicule: vehiculeId, p_debut: debut, p_fin: fin, p_km: kmPeriode, p_montant: montant, p_libelle: libelle,
    });
    if (e2) throw new Error(e2.message);
    return { ok: `Note de frais créée : ${montant.toFixed(2)} € (dépenses, à rembourser)` };
  });
}
