"use server";

import { executer } from "@/lib/action";
import { contexteEcriture, nombre, texte } from "@/lib/auth";
import { eur } from "@/lib/format";
import { chargerImmobilisations, dotationsAPasser } from "@/lib/immobilisations";
import type { EtatAction } from "@/lib/types";

export async function comptabiliserDotations(fin: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const lignes = dotationsAPasser(await chargerImmobilisations(supabase, entreprise), fin);
    if (lignes.length === 0) throw new Error("Aucune dotation à enregistrer pour cet exercice");
    const { data, error } = await supabase.rpc("enregistrer_dotations", {
      p_entreprise: entreprise.id,
      p_fin: fin,
      p_lignes: lignes.map((l) => ({ immobilisation_id: l.immobilisation_id, montant: l.montant })),
    });
    if (error) throw new Error(error.message);
    const total = lignes.reduce((s, l) => s + l.montant, 0);
    return { ok: `Dotations aux amortissements comptabilisées : ${eur(total)} (${data} immobilisation(s))` };
  });
}

export async function annulerDotations(fin: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { error } = await supabase.rpc("annuler_dotations", { p_entreprise: entreprise.id, p_fin: fin });
    if (error) throw new Error(error.message);
    return { ok: "Dotations de l'exercice annulées" };
  });
}

export async function modifierImmobilisation(id: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const duree = Math.round(nombre(fd, "duree_annees") * 12);
    if (duree < 12 || duree > 600) throw new Error("Durée entre 1 et 50 ans");
    const { error } = await supabase
      .from("immobilisations")
      .update({ libelle: texte(fd, "libelle", 200), duree_mois: duree })
      .eq("id", id)
      .eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.message);
    return { ok: "Enregistré" };
  });
}
