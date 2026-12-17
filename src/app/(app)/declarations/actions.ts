"use server";

import { executer } from "@/lib/action";
import { contexteEcriture, nombre, texte } from "@/lib/auth";
import { chargerTva, exerciceDecale } from "@/lib/declarations/chargement";
import { ecrireParametres, lireParametres, NATURES_AJUSTEMENT, type SensAjustement } from "@/lib/declarations/liasse";
import type { FormulaireTva } from "@/lib/declarations/tva";
import { aujourdhui, eur } from "@/lib/format";
import type { EtatAction } from "@/lib/types";

const reDate = /^\d{4}-\d{2}-\d{2}$/;

function verifierPeriode(debut: string, fin: string) {
  if (!reDate.test(debut) || !reDate.test(fin) || fin < debut) throw new Error("Période invalide");
}

/** Liquidation : recalcul serveur, refus si un contrôle est en erreur, OD passées et période verrouillée en base. */
export async function liquiderTva(formulaire: FormulaireTva, debut: string, fin: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    if (formulaire !== "CA3" && formulaire !== "CA12") throw new Error("Formulaire inconnu");
    verifierPeriode(debut, fin);
    const { declaration, enregistree } = await chargerTva(supabase, entreprise, { formulaire, periode: { debut, fin, libelle: "" } });
    if (enregistree) throw new Error("Cette période est déjà liquidée");
    const erreurs = declaration.controles.filter((c) => c.niveau === "erreur");
    if (erreurs.length > 0) throw new Error(`Liquidation impossible : ${erreurs[0].message}`);
    const cases: Record<string, number> = {};
    for (const l of declaration.cadres.flatMap((c) => c.lignes)) cases[l.cle] = l.montant;
    const { error } = await supabase.rpc("liquider_tva", {
      p_entreprise: entreprise.id,
      p_formulaire: formulaire,
      p_debut: debut,
      p_fin: fin,
      p_acomptes: declaration.resultat.acomptes,
      p_cases: cases,
    });
    if (error) throw new Error(error.message);
    const r = declaration.resultat;
    const montant = formulaire === "CA12" ? r.soldeAPayer : r.tvaNette;
    return { ok: montant > 0 ? `TVA liquidée : ${eur(montant)} à payer, période verrouillée` : `TVA liquidée : crédit de ${eur(r.credit + r.excedent)}, période verrouillée` };
  });
}

export async function annulerLiquidation(id: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, estAdmin } = await contexteEcriture();
    if (!estAdmin) throw new Error("Réservé aux administrateurs");
    const { error } = await supabase.rpc("annuler_liquidation_tva", { p_declaration: id });
    if (error) throw new Error(error.message);
    return { ok: "Liquidation annulée : écritures supprimées, période déverrouillée" };
  });
}

/** CA12 : acomptes réellement versés (vide = estimation depuis l'année précédente). */
export async function enregistrerAcomptesCA12(fin: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    if (!reDate.test(fin)) throw new Error("Période invalide");
    const brut = texte(fd, "acomptes_verses", 20);
    const valeur = brut === "" ? null : nombre(fd, "acomptes_verses");
    if (valeur !== null && (valeur < 0 || valeur > 1e9)) throw new Error("Montant d'acomptes invalide");
    const { error } = await supabase
      .from("declarations_parametres")
      .upsert({ entreprise_id: entreprise.id, formulaire: "CA12", fin, valeurs: { acomptes_verses: valeur === null ? null : Math.round(valeur * 100) / 100 }, maj_le: new Date().toISOString() }, { onConflict: "entreprise_id,formulaire,fin" });
    if (error) throw new Error(error.message);
    return { ok: valeur === null ? "Acomptes : estimation automatique" : `Acomptes enregistrés : ${eur(valeur)}` };
  });
}

function exerciceDemande(decalage: number, entreprise: Parameters<typeof exerciceDecale>[0]) {
  if (!Number.isInteger(decalage) || decalage > 0 || decalage < -20) throw new Error("Exercice invalide");
  return exerciceDecale(entreprise, decalage, aujourdhui());
}

export async function ajouterAjustement(decalage: number, _: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const ex = exerciceDemande(decalage, entreprise);
    // Liste déroulante « sens:nature » (ou champs séparés)
    const [sensChoisi, natureChoisie] = texte(fd, "nature_sens", 70).split(":");
    const sens = (sensChoisi || texte(fd, "sens", 20)) as SensAjustement;
    if (sens !== "reintegration" && sens !== "deduction") throw new Error("Choisissez réintégration ou déduction");
    const nature = natureChoisie || texte(fd, "nature", 40);
    const natures: Record<string, string> = NATURES_AJUSTEMENT[sens];
    if (!Object.hasOwn(natures, nature)) throw new Error("Nature inconnue pour ce sens");
    const libelle = texte(fd, "libelle", 200) || natures[nature];
    const montant = Math.round(nombre(fd, "montant") * 100) / 100;
    if (montant <= 0 || montant > 1e10) throw new Error("Montant positif attendu");
    const { error } = await supabase.from("declarations_ajustements").insert({ entreprise_id: entreprise.id, exercice_fin: ex.fin, sens, nature, libelle, montant });
    if (error) throw new Error(error.message);
    return { ok: `${sens === "reintegration" ? "Réintégration" : "Déduction"} de ${eur(montant)} enregistrée` };
  });
}

export async function supprimerAjustement(id: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { error, count } = await supabase.from("declarations_ajustements").delete({ count: "exact" }).eq("id", id).eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.message);
    if (!count) throw new Error("Saisie introuvable");
    return { ok: "Saisie supprimée" };
  });
}

export async function enregistrerParametresLiasse(decalage: number, _: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const ex = exerciceDemande(decalage, entreprise);
    const positif = (cle: string, libelle: string) => {
      const v = nombre(fd, cle);
      if (v < 0 || v > 1e10) throw new Error(`${libelle} : montant positif attendu`);
      return v;
    };
    const acomptes = texte(fd, "acomptes_is_verses", 20);
    const p = lireParametres({
      taux_reduit: fd.get("taux_reduit") === "on",
      deficits_anterieurs: positif("deficits_anterieurs", "Déficits antérieurs"),
      credits_impot: positif("credits_impot", "Crédits d'impôt"),
      acomptes_is_verses: acomptes === "" ? null : positif("acomptes_is_verses", "Acomptes versés"),
    });
    const { error } = await supabase
      .from("declarations_parametres")
      .upsert({ entreprise_id: entreprise.id, formulaire: "LIASSE", fin: ex.fin, valeurs: ecrireParametres(p), maj_le: new Date().toISOString() }, { onConflict: "entreprise_id,formulaire,fin" });
    if (error) throw new Error(error.message);
    return { ok: "Paramètres fiscaux de l'exercice enregistrés" };
  });
}
