/** Prévision de trésorerie (module pur) : solde projeté semaine par semaine. */
import { ajouterJours, arrondi2 } from "./format";

export type Mouvement = { date: string; montant: number; libelle: string; categorie: "client" | "recurrent" | "fournisseur" | "fiscal" | "charges"; enRetard?: boolean };
export type Point = { date: string; solde: number };

export type EntreePrevision = {
  aujourdhui: string;
  solde: number;
  mouvements: Mouvement[];
  /** Dépenses courantes moyennes non encore saisies, réparties chaque semaine. */
  chargesMensuelles: number;
  horizonJours?: number;
  /** Délai supposé pour encaisser une facture déjà en retard. */
  delaiRetardJours?: number;
};

export function projeterTresorerie(p: EntreePrevision) {
  const horizon = p.horizonJours ?? 90;
  const fin = ajouterJours(p.aujourdhui, horizon);
  const retard = p.delaiRetardJours ?? 7;

  const mouvements: Mouvement[] = p.mouvements
    .filter((m) => Math.abs(m.montant) >= 0.005)
    .map((m) => (m.date < p.aujourdhui ? { ...m, date: ajouterJours(p.aujourdhui, m.montant > 0 ? retard : 0), enRetard: true } : m))
    .filter((m) => m.date <= fin);

  const semaines = Math.ceil(horizon / 7);
  const chargeHebdo = arrondi2((p.chargesMensuelles * 12) / 52);
  for (let s = 1; s <= semaines && chargeHebdo > 0; s++) {
    mouvements.push({ date: ajouterJours(p.aujourdhui, s * 7), montant: -chargeHebdo, libelle: "Dépenses courantes (moyenne)", categorie: "charges" });
  }
  mouvements.sort((a, b) => a.date.localeCompare(b.date) || b.montant - a.montant);

  const points: Point[] = [{ date: p.aujourdhui, solde: arrondi2(p.solde) }];
  let solde = p.solde;
  let i = 0;
  for (let s = 1; s <= semaines; s++) {
    const borne = ajouterJours(p.aujourdhui, s * 7);
    while (i < mouvements.length && mouvements[i].date <= borne) solde += mouvements[i++].montant;
    points.push({ date: borne, solde: arrondi2(solde) });
  }

  const minimum = points.reduce((a, b) => (b.solde < a.solde ? b : a));
  const entrees = arrondi2(mouvements.filter((m) => m.montant > 0).reduce((t, m) => t + m.montant, 0));
  const sorties = arrondi2(mouvements.filter((m) => m.montant < 0).reduce((t, m) => t - m.montant, 0));
  return { points, mouvements, minimum, entrees, sorties, soldeFinal: points[points.length - 1].solde };
}
