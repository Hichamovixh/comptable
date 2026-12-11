import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { exercicesDepuis, planAmortissement, type Exercice, type LignePlan } from "./amortissement";
import type { Entreprise } from "./types";

export type Immo = { id: string; libelle: string; compte: string; valeur_ht: number; mise_en_service: string; duree_mois: number; depense_id: string | null };
export type Dotation = { immobilisation_id: string; exercice_fin: string; montant: number };

/** Exercices de l'entreprise couvrant 20 ans avant et 20 ans après l'exercice de référence. */
export function exercicesEntreprise(e: Entreprise): Exercice[] {
  const recule = (d: string) => `${Number(d.slice(0, 4)) - 20}${d.slice(4)}`;
  return exercicesDepuis({ debut: recule(e.debut_exercice), fin: recule(e.fin_exercice) }, 50);
}

export async function chargerImmobilisations(supabase: SupabaseClient, e: Entreprise) {
  const [{ data: i }, { data: d }] = await Promise.all([
    supabase.from("immobilisations").select("*").eq("entreprise_id", e.id).order("mise_en_service"),
    supabase.from("dotations").select("immobilisation_id, exercice_fin, montant").eq("entreprise_id", e.id),
  ]);
  const immos = ((i ?? []) as Immo[]).map((x) => ({ ...x, valeur_ht: Number(x.valeur_ht) }));
  const dotations = ((d ?? []) as Dotation[]).map((x) => ({ ...x, montant: Number(x.montant) }));
  const exercices = exercicesEntreprise(e);
  return immos.map((immo) => {
    const plan: LignePlan[] = planAmortissement({ valeur: immo.valeur_ht, miseEnService: immo.mise_en_service, dureeMois: immo.duree_mois }, exercices);
    const passees = dotations.filter((x) => x.immobilisation_id === immo.id);
    const cumulPasse = passees.reduce((s, x) => s + x.montant, 0);
    return { immo, plan, dotations: passees, vnc: Math.round((immo.valeur_ht - cumulPasse) * 100) / 100 };
  });
}

/** Dotations à enregistrer pour un exercice (plan, plafonné au reste à amortir, hors déjà passées). */
export function dotationsAPasser(liste: Awaited<ReturnType<typeof chargerImmobilisations>>, fin: string) {
  return liste
    .filter((x) => !x.dotations.some((d) => d.exercice_fin === fin))
    .map((x) => {
      const ligne = x.plan.find((l) => l.exercice.fin === fin);
      const reste = x.immo.valeur_ht - x.dotations.reduce((s, d) => s + d.montant, 0);
      return { immobilisation_id: x.immo.id, libelle: x.immo.libelle, montant: Math.round(Math.min(ligne?.dotation ?? 0, reste) * 100) / 100 };
    })
    .filter((x) => x.montant > 0);
}
