/**
 * Impôt sur les sociétés : calcul (taux réduit 15 % puis 25 %), acomptes (2571), solde (2572) et calendrier.
 * Cohérent avec le simulateur (impotSocietes) et la prévision de trésorerie (acompte = IS N-1 / 4 au-delà de 3 000 €).
 * Module pur.
 */
import { arrondi2 } from "../format";

export const PLAFOND_TAUX_REDUIT = 42500;
export const TAUX_REDUIT = 0.15;
export const TAUX_NORMAL = 0.25;
export const SEUIL_ACOMPTES = 3000;

export type Exercice = { debut: string; fin: string };

/** Durée de l'exercice en mois (arrondie au mois le plus proche, 12 pour un exercice civil). */
export function dureeMois(e: Exercice): number {
  const d = new Date(`${e.debut}T00:00:00Z`);
  const f = new Date(`${e.fin}T00:00:00Z`);
  f.setUTCDate(f.getUTCDate() + 1);
  const mois = (f.getUTCFullYear() - d.getUTCFullYear()) * 12 + (f.getUTCMonth() - d.getUTCMonth()) + (f.getUTCDate() - d.getUTCDate()) / 30;
  return Math.max(1, Math.round(mois));
}

export type CalculIS = {
  base: number;
  baseTauxReduit: number;
  baseTauxNormal: number;
  isTauxReduit: number;
  isTauxNormal: number;
  total: number;
  plafondTauxReduit: number;
};

/**
 * IS d'un exercice : bénéfice imposable arrondi à l'euro, taux réduit sur la fraction ≤ 42 500 €
 * (proratisée si l'exercice ne dure pas 12 mois) lorsque les conditions PME sont remplies.
 */
export function calculerIS(beneficeFiscal: number, tauxReduit: boolean, duree = 12): CalculIS {
  const base = Math.max(0, Math.round(beneficeFiscal));
  const plafond = tauxReduit ? Math.round((PLAFOND_TAUX_REDUIT * duree) / 12) : 0;
  const baseTauxReduit = Math.min(base, plafond);
  const baseTauxNormal = base - baseTauxReduit;
  const isTauxReduit = arrondi2(baseTauxReduit * TAUX_REDUIT);
  const isTauxNormal = arrondi2(baseTauxNormal * TAUX_NORMAL);
  return { base, baseTauxReduit, baseTauxNormal, isTauxReduit, isTauxNormal, total: arrondi2(isTauxReduit + isTauxNormal), plafondTauxReduit: plafond };
}

const ECHEANCES_FIXES = ["03-15", "06-15", "09-15", "12-15"];

/** Jour ouvré (lundi-vendredi, 1er et 8 mai fériés) suivant une date. */
function jourOuvreSuivant(d: string, rang: number): string {
  const x = new Date(`${d}T00:00:00Z`);
  let n = 0;
  while (n < rang) {
    x.setUTCDate(x.getUTCDate() + 1);
    const iso = x.toISOString().slice(0, 10);
    const jour = x.getUTCDay();
    if (jour !== 0 && jour !== 6 && !iso.endsWith("-05-01") && !iso.endsWith("-05-08")) n++;
  }
  return x.toISOString().slice(0, 10);
}

function finDeMoisDecale(d: string, mois: number): string {
  const x = new Date(`${d.slice(0, 7)}-01T00:00:00Z`);
  x.setUTCMonth(x.getUTCMonth() + mois + 1, 0);
  return x.toISOString().slice(0, 10);
}

function quinzeDuMois(d: string, mois: number): string {
  const x = new Date(`${d.slice(0, 7)}-01T00:00:00Z`);
  x.setUTCMonth(x.getUTCMonth() + mois);
  return `${x.toISOString().slice(0, 7)}-15`;
}

/**
 * Date limite de dépôt de la liasse (2065 + 2033) : exercice clos le 31 décembre → 2e jour ouvré
 * suivant le 1er mai (délai supplémentaire de 15 jours en télédéclaration) ; sinon 3 mois après la clôture.
 */
export function dateLimiteLiasse(fin: string): string {
  if (fin.endsWith("-12-31")) return jourOuvreSuivant(`${Number(fin.slice(0, 4)) + 1}-05-01`, 2);
  return finDeMoisDecale(fin, 3);
}

/** Solde d'IS (2572) : le 15 du 4e mois suivant la clôture ; le 15 mai pour une clôture au 31 décembre. */
export function dateLimiteSolde(fin: string): string {
  if (fin.endsWith("-12-31")) return `${Number(fin.slice(0, 4)) + 1}-05-15`;
  return quinzeDuMois(fin, 4);
}

export type Acompte = { numero: number; date: string; montant: number; base: string };

export type EntreeAcomptes = {
  exercice: Exercice;
  /** IS (avant crédits d'impôt) de l'exercice précédent, null pour un premier exercice. */
  isReference: number | null;
  /** IS de l'avant-dernier exercice (base du 1er acompte si la liasse N-1 n'est pas encore due). */
  isAvantDernier: number | null;
  /** Fin de l'exercice précédent (pour la date limite de sa liasse). */
  finReference?: string | null;
};

/**
 * Acomptes d'IS (relevé 2571) aux 15 mars, 15 juin, 15 septembre et 15 décembre compris dans l'exercice :
 * 25 % de l'IS de référence, aucun si cet IS ne dépasse pas 3 000 €. Le premier acompte échu avant la date
 * de dépôt de la liasse N-1 est calculé sur l'avant-dernier exercice et régularisé sur le deuxième.
 */
export function acomptesIS(e: EntreeAcomptes): { acomptes: Acompte[]; dispense: string | null } {
  if (e.isReference === null) return { acomptes: [], dispense: "Premier exercice : aucun acompte (le solde est payé en une fois)." };
  const dates: string[] = [];
  for (let a = Number(e.exercice.debut.slice(0, 4)); a <= Number(e.exercice.fin.slice(0, 4)); a++) {
    for (const md of ECHEANCES_FIXES) {
      const d = `${a}-${md}`;
      if (d >= e.exercice.debut && d <= e.exercice.fin) dates.push(d);
    }
  }
  const dates4 = dates.slice(0, 4);
  if (e.isReference <= SEUIL_ACOMPTES) {
    return { acomptes: [], dispense: `IS de l'exercice précédent (${e.isReference.toFixed(2)} €) inférieur ou égal à ${SEUIL_ACOMPTES} € : dispense d'acomptes.` };
  }
  const quart = arrondi2(e.isReference / 4);
  const limiteN1 = e.finReference ? dateLimiteLiasse(e.finReference) : null;
  const acomptes: Acompte[] = [];
  dates4.forEach((date, i) => {
    if (i === 0 && limiteN1 && date < limiteN1 && e.isAvantDernier !== null) {
      const premier = e.isAvantDernier > SEUIL_ACOMPTES ? arrondi2(e.isAvantDernier / 4) : 0;
      acomptes.push({ numero: 1, date, montant: premier, base: "25 % de l'IS de l'avant-dernier exercice (liasse N-1 non encore déposée)" });
      return;
    }
    if (i === 1 && acomptes[0] && acomptes[0].base.includes("avant-dernier")) {
      acomptes.push({ numero: 2, date, montant: Math.max(0, arrondi2(quart * 2 - acomptes[0].montant)), base: "50 % de l'IS N-1 moins le 1er acompte (régularisation)" });
      return;
    }
    acomptes.push({ numero: i + 1, date, montant: quart, base: "25 % de l'IS de l'exercice précédent" });
  });
  return { acomptes, dispense: null };
}

export type Solde2572 = { isTotal: number; creditsImpot: number; acomptes: number; solde: number; excedent: number; date: string };

/** Solde d'IS : IS dû − crédits d'impôt − acomptes versés (excédent restituable si négatif). */
export function soldeIS(isTotal: number, creditsImpot: number, acomptesVerses: number, fin: string): Solde2572 {
  const net = arrondi2(isTotal - creditsImpot - acomptesVerses);
  return { isTotal, creditsImpot, acomptes: acomptesVerses, solde: Math.max(0, net), excedent: Math.max(0, -net), date: dateLimiteSolde(fin) };
}

export type Echeance = { date: string; libelle: string; montant: number | null; formulaire: string };

/** Calendrier de l'exercice : acomptes, liasse et solde. */
export function calendrierIS(exercice: Exercice, acomptes: Acompte[], solde: Solde2572 | null): Echeance[] {
  const liste: Echeance[] = acomptes.map((a) => ({ date: a.date, libelle: `Acompte d'IS n° ${a.numero}`, montant: a.montant, formulaire: "2571" }));
  liste.push({ date: dateLimiteLiasse(exercice.fin), libelle: "Liasse fiscale 2065 + 2033 (télédéclaration)", montant: null, formulaire: "2065" });
  if (solde) liste.push({ date: solde.date, libelle: solde.excedent > 0 ? "Relevé de solde (excédent à restituer)" : "Solde d'IS", montant: solde.excedent > 0 ? -solde.excedent : solde.solde, formulaire: "2572" });
  return liste.sort((a, b) => a.date.localeCompare(b.date));
}
