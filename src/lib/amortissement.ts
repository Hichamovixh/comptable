/**
 * Amortissement linéaire au prorata temporis, convention française 30/360
 * (mois de 30 jours, année de 360 jours). Module pur.
 */
import { arrondi2 } from "./format";

/** Nombre de jours 30/360 entre deux dates incluses (méthode européenne). */
export function jours360(debut: string, fin: string): number {
  if (fin < debut) return 0;
  const [a1, m1, j1] = debut.split("-").map(Number);
  const [a2, m2, j2] = fin.split("-").map(Number);
  const d1 = Math.min(j1, 30);
  const d2 = Math.min(j2, 30);
  return (a2 - a1) * 360 + (m2 - m1) * 30 + (d2 - d1) + 1;
}

export type Immobilisation = { valeur: number; miseEnService: string; dureeMois: number };
export type Exercice = { debut: string; fin: string };
export type LignePlan = { exercice: Exercice; dotation: number; cumul: number; vnc: number };

/** Plan d'amortissement complet sur les exercices fournis (triés), jusqu'à amortissement total. */
export function planAmortissement(immo: Immobilisation, exercices: Exercice[]): LignePlan[] {
  const annuite = immo.valeur / (immo.dureeMois / 12);
  let cumul = 0;
  const lignes: LignePlan[] = [];
  for (const ex of exercices) {
    if (ex.fin < immo.miseEnService) continue;
    if (cumul >= immo.valeur - 0.005) break;
    const debut = ex.debut > immo.miseEnService ? ex.debut : immo.miseEnService;
    const jours = Math.min(jours360(debut, ex.fin), 360);
    let dotation = arrondi2((annuite * jours) / 360);
    dotation = Math.min(dotation, arrondi2(immo.valeur - cumul));
    cumul = arrondi2(cumul + dotation);
    lignes.push({ exercice: ex, dotation, cumul, vnc: arrondi2(immo.valeur - cumul) });
  }
  return lignes;
}

/** Exercices successifs à partir d'un exercice de référence (exercices de 12 mois). */
export function exercicesDepuis(premier: Exercice, nombre: number): Exercice[] {
  const decale = (d: string, n: number) => `${Number(d.slice(0, 4)) + n}${d.slice(4)}`;
  return Array.from({ length: nombre }, (_, i) => ({ debut: decale(premier.debut, i), fin: decale(premier.fin, i) }));
}

/** Compte d'amortissement associé : 218300 → 281830, 205000 → 280500. */
export function compteAmortissement(compteImmo: string): string {
  return `28${compteImmo.slice(1, 5)}`;
}

export const DUREES_PAR_DEFAUT: Record<string, number> = { "218300": 36, "205000": 12, "218400": 120, "218200": 60 };
