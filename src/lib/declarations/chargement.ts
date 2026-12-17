import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ajouterJours } from "../format";
import { exerciceCourant } from "../periodes";
import type { Entreprise } from "../types";
import { acomptesIS, calendrierIS, type Acompte, type Echeance, type Exercice } from "./is";
import { lireParametres, preparerLiasse, type Ajustement, type Liasse, type ParametresLiasse } from "./liasse";
import { acomptesCA12, declarationTvaApplicable, periodesTva, preparerTva, type DeclarationEnregistree, type DeclarationTva, type DonneeTva, type FormulaireTva } from "./tva";
import type { Mouvement, PeriodeDecl, Solde } from "./types";

const ORIGINE = "1900-01-01";
const reDate = /^\d{4}-\d{2}-\d{2}$/;

function decalerAn(d: string, n: number): string {
  return `${Number(d.slice(0, 4)) + n}${d.slice(4)}`;
}

/** Résultat d'un appel de fonction SQL (erreur levée). */
async function lignes<T>(appel: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await appel;
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}

function normaliserDonnees(lignes: DonneeTva[]): DonneeTva[] {
  return lignes.map((d) => ({ ...d, taux: d.taux === null ? null : Number(d.taux), base_ht: Number(d.base_ht), tva: Number(d.tva), nb: Number(d.nb), pieces: d.pieces ?? [] }));
}

export type ParamsTva = { formulaire: FormulaireTva; periode: PeriodeDecl; annee: number; rythme: "mois" | "trimestre"; periodes: PeriodeDecl[] };

/** Formulaire et période demandés (paramètres d'URL validés), d'après le régime de l'entreprise. */
export function lireParamsTva(sp: Record<string, string | string[] | undefined>, e: Entreprise, jour: string): ParamsTva | null {
  const app = declarationTvaApplicable(e.regime_tva);
  if (!app.formulaire) return null;
  const formulaire: FormulaireTva = sp.formulaire === "CA3" || sp.formulaire === "CA12" ? sp.formulaire : app.formulaire;
  const anneeDefaut = Number(jour.slice(0, 4)) - (formulaire === "CA12" ? 1 : 0);
  const anneeFin = typeof sp.fin === "string" && reDate.test(sp.fin) ? Number(sp.fin.slice(0, 4)) : anneeDefaut;
  const annee = typeof sp.annee === "string" && /^\d{4}$/.test(sp.annee) ? Number(sp.annee) : anneeFin;
  const rythme = sp.rythme === "trimestre" ? "trimestre" : "mois";
  const exercice = sp.base === "exercice" ? exercicePourAnnee(e, annee) : undefined;
  const periodes = periodesTva(formulaire, annee, rythme, exercice);
  const demandee = typeof sp.debut === "string" && reDate.test(sp.debut) ? periodes.find((p) => p.debut === sp.debut) : undefined;
  // Par défaut : dernière période terminée de l'année, sinon la première
  const terminees = periodes.filter((p) => p.fin < jour);
  const periode = demandee ?? terminees[terminees.length - 1] ?? periodes[0];
  return { formulaire, periode, annee, rythme, periodes };
}

/** Exercice de l'entreprise qui se termine dans l'année donnée. */
export function exercicePourAnnee(e: Entreprise, annee: number): Exercice {
  const n = annee - Number(e.fin_exercice.slice(0, 4));
  return { debut: decalerAn(e.debut_exercice, n), fin: decalerAn(e.fin_exercice, n) };
}

export type DonneesTvaChargees = {
  declaration: DeclarationTva;
  enregistree: DeclarationEnregistree | null;
  derniere: DeclarationEnregistree | null;
  historique: DeclarationEnregistree[];
  acomptesSaisis: number | null;
  acomptesEstimes: number;
};

export async function chargerTva(supabase: SupabaseClient, e: Entreprise, p: { formulaire: FormulaireTva; periode: PeriodeDecl }): Promise<DonneesTvaChargees> {
  const { periode } = p;
  const veille = ajouterJours(periode.debut, -1);
  const precedente = { debut: decalerAn(periode.debut, -1), fin: decalerAn(periode.fin, -1) };
  const [donnees, mouvements, cumulDonnees, cumulMouvements, avant, decl, params, donneesN1] = await Promise.all([
    lignes<DonneeTva>(supabase.rpc("donnees_tva", { p_entreprise: e.id, p_debut: periode.debut, p_fin: periode.fin })),
    lignes<Mouvement>(supabase.rpc("mouvements_comptes", { p_entreprise: e.id, p_debut: periode.debut, p_fin: periode.fin })),
    lignes<DonneeTva>(supabase.rpc("donnees_tva", { p_entreprise: e.id, p_debut: ORIGINE, p_fin: periode.fin })),
    lignes<Mouvement>(supabase.rpc("mouvements_comptes", { p_entreprise: e.id, p_debut: ORIGINE, p_fin: periode.fin })),
    lignes<Solde>(supabase.rpc("soldes", { p_entreprise: e.id, p_debut: ORIGINE, p_fin: veille })),
    supabase.from("declarations_tva").select("id, formulaire, debut, fin, collectee, deductible, credit_anterieur, credit_impute, acomptes, tva_nette, credit_a_reporter, liquidee_le").eq("entreprise_id", e.id).order("debut", { ascending: false }),
    p.formulaire === "CA12"
      ? supabase.from("declarations_parametres").select("valeurs").eq("entreprise_id", e.id).eq("formulaire", "CA12").eq("fin", periode.fin).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    p.formulaire === "CA12" ? lignes<DonneeTva>(supabase.rpc("donnees_tva", { p_entreprise: e.id, p_debut: precedente.debut, p_fin: precedente.fin })) : Promise.resolve([] as DonneeTva[]),
  ]);
  if (decl.error) throw new Error(decl.error.message);
  if (params.error) throw new Error(params.error.message);
  const historique = ((decl.data ?? []) as DeclarationEnregistree[]).map((d) => ({
    ...d,
    collectee: Number(d.collectee),
    deductible: Number(d.deductible),
    credit_anterieur: Number(d.credit_anterieur),
    credit_impute: Number(d.credit_impute),
    acomptes: Number(d.acomptes),
    tva_nette: Number(d.tva_nette),
    credit_a_reporter: Number(d.credit_a_reporter),
  }));
  const enregistree = historique.find((d) => d.debut === periode.debut && d.fin === periode.fin) ?? null;
  const credit445670 = avant.filter((s) => s.compte_num === "445670").reduce((t, s) => t + Number(s.debit) - Number(s.credit), 0);

  // CA12 : acomptes saisis, sinon estimés depuis l'année précédente (55 % + 40 % de sa TVA due hors immobilisations)
  const valeurs = (params.data as { valeurs: Record<string, unknown> } | null)?.valeurs ?? {};
  const acomptesSaisis = typeof valeurs.acomptes_verses === "number" && valeurs.acomptes_verses >= 0 ? valeurs.acomptes_verses : null;
  let acomptesEstimes = 0;
  if (p.formulaire === "CA12") {
    const n1 = normaliserDonnees(donneesN1);
    const base = n1.filter((d) => d.sens === "collectee" && d.regime === "france").reduce((t, d) => t + d.tva, 0) - n1.filter((d) => d.sens === "deductible" && !d.compte.startsWith("2")).reduce((t, d) => t + d.tva, 0);
    acomptesEstimes = acomptesCA12(base, Number(periode.fin.slice(0, 4))).reduce((t, a) => t + a.montant, 0);
  }
  const acomptes = enregistree ? enregistree.acomptes : acomptesSaisis ?? acomptesEstimes;

  const declaration = preparerTva({
    formulaire: p.formulaire,
    regimeTva: e.regime_tva,
    tvaSurDebits: e.tva_sur_debits,
    periode,
    donnees: normaliserDonnees(donnees),
    creditAnterieur: enregistree ? enregistree.credit_anterieur : Math.max(0, credit445670),
    acomptes,
    mouvements,
    cumul: { donnees: normaliserDonnees(cumulDonnees), mouvements: cumulMouvements },
    enregistree,
    millesime: Number(periode.fin.slice(0, 4)),
  });
  return { declaration, enregistree, derniere: historique[0] ?? null, historique, acomptesSaisis, acomptesEstimes };
}

/** Exercice demandé : décalage en années depuis l'exercice courant (0, -1, -2…). */
export function exerciceDecale(e: Entreprise, decalage: number, jour: string): Exercice {
  const c = exerciceCourant(e, jour);
  return { debut: decalerAn(c.debut, decalage), fin: decalerAn(c.fin, decalage) };
}

type DonneesExercice = { soldesAvant: Solde[]; mouvements: Mouvement[]; ajustements: Ajustement[]; parametres: ParametresLiasse; vide: boolean };

async function donneesExercice(supabase: SupabaseClient, e: Entreprise, ex: Exercice): Promise<DonneesExercice> {
  const [soldesAvant, mouvements, aj, pa] = await Promise.all([
    lignes<Solde>(supabase.rpc("soldes", { p_entreprise: e.id, p_debut: ORIGINE, p_fin: ajouterJours(ex.debut, -1) })),
    lignes<Mouvement>(supabase.rpc("mouvements_comptes", { p_entreprise: e.id, p_debut: ex.debut, p_fin: ex.fin })),
    supabase.from("declarations_ajustements").select("id, sens, nature, libelle, montant").eq("entreprise_id", e.id).eq("exercice_fin", ex.fin).order("created_at"),
    supabase.from("declarations_parametres").select("valeurs").eq("entreprise_id", e.id).eq("formulaire", "LIASSE").eq("fin", ex.fin).maybeSingle(),
  ]);
  if (aj.error) throw new Error(aj.error.message);
  if (pa.error) throw new Error(pa.error.message);
  const ajustements = ((aj.data ?? []) as Ajustement[]).map((a) => ({ ...a, montant: Number(a.montant) }));
  const parametres = lireParametres((pa.data as { valeurs: unknown } | null)?.valeurs);
  const vide = soldesAvant.length === 0 && mouvements.length === 0;
  return { soldesAvant, mouvements, ajustements, parametres, vide };
}

/** IS (avant crédits) d'un exercice passé, null s'il n'a aucune écriture (exercice inexistant). */
async function isExercice(supabase: SupabaseClient, e: Entreprise, ex: Exercice): Promise<number | null> {
  const d = await donneesExercice(supabase, e, ex);
  if (d.mouvements.length === 0) return d.soldesAvant.length === 0 ? null : 0;
  return preparerLiasse({ exercice: ex, ...d, acomptesCalcules: 0 }).is.total;
}

export type LiasseChargee = {
  exercice: Exercice;
  liasse: Liasse;
  ajustements: Ajustement[];
  parametres: ParametresLiasse;
  acomptes: Acompte[];
  dispense: string | null;
  calendrier: Echeance[];
  isReference: number | null;
  paiementsIS: number;
};

export async function chargerLiasse(supabase: SupabaseClient, e: Entreprise, ex: Exercice): Promise<LiasseChargee> {
  const n1 = { debut: decalerAn(ex.debut, -1), fin: decalerAn(ex.fin, -1) };
  const n2 = { debut: decalerAn(ex.debut, -2), fin: decalerAn(ex.fin, -2) };
  const [d, isN1, isN2] = await Promise.all([donneesExercice(supabase, e, ex), isExercice(supabase, e, n1), isExercice(supabase, e, n2)]);
  // Premier exercice : aucune écriture avant son début
  const isReference = d.soldesAvant.length === 0 ? null : isN1;
  const { acomptes, dispense } = acomptesIS({ exercice: ex, isReference, isAvantDernier: isN2, finReference: n1.fin });
  const acomptesCalcules = acomptes.reduce((t, a) => t + a.montant, 0);
  const liasse = preparerLiasse({ exercice: ex, soldesAvant: d.soldesAvant, mouvements: d.mouvements, ajustements: d.ajustements, parametres: d.parametres, acomptesCalcules, millesime: Number(ex.fin.slice(0, 4)) + 1 });
  const paiementsIS = d.mouvements.filter((m) => m.compte_num.startsWith("444") && m.journal_code === "BQ").reduce((t, m) => t + Number(m.debit), 0);
  return {
    exercice: ex,
    liasse,
    ajustements: d.ajustements,
    parametres: d.parametres,
    acomptes,
    dispense,
    calendrier: calendrierIS(ex, acomptes, liasse.solde),
    isReference,
    paiementsIS,
  };
}
