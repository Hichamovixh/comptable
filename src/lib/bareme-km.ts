/**
 * Barème kilométrique fiscal (voitures), inchangé depuis 2023 et non revalorisé en 2026.
 * À vérifier chaque année sur impots.gouv.fr. Véhicules 100 % électriques : majoration de 20 %.
 * Module pur.
 */
import { arrondi2 } from "./format";

type Tranche = { a: number; b: number };
/** Par puissance fiscale : [jusqu'à 5 000 km, de 5 001 à 20 000 km, au-delà] → montant = d × a + b */
export const BAREME_VOITURES: Record<3 | 4 | 5 | 6 | 7, [Tranche, Tranche, Tranche]> = {
  3: [{ a: 0.529, b: 0 }, { a: 0.316, b: 1065 }, { a: 0.37, b: 0 }],
  4: [{ a: 0.606, b: 0 }, { a: 0.34, b: 1330 }, { a: 0.407, b: 0 }],
  5: [{ a: 0.636, b: 0 }, { a: 0.357, b: 1395 }, { a: 0.427, b: 0 }],
  6: [{ a: 0.665, b: 0 }, { a: 0.374, b: 1457 }, { a: 0.447, b: 0 }],
  7: [{ a: 0.697, b: 0 }, { a: 0.394, b: 1515 }, { a: 0.47, b: 0 }],
};
export const ANNEE_BAREME = "2023-2026";

export function puissanceBareme(cv: number): 3 | 4 | 5 | 6 | 7 {
  return Math.min(7, Math.max(3, Math.round(cv))) as 3 | 4 | 5 | 6 | 7;
}

/** Indemnité annuelle pour une distance totale parcourue dans l'année. */
export function indemniteAnnuelle(km: number, cv: number, electrique: boolean): number {
  if (km <= 0) return 0;
  const t = BAREME_VOITURES[puissanceBareme(cv)];
  const tranche = km <= 5000 ? t[0] : km <= 20000 ? t[1] : t[2];
  return arrondi2((km * tranche.a + tranche.b) * (electrique ? 1.2 : 1));
}

/**
 * Indemnité d'une période (ex. un mois) : différence entre l'indemnité annuelle à fin de période
 * et celle déjà due avant. Le changement de tranche est ainsi intégré au fil de l'année.
 */
export function indemnitePeriode(kmAvant: number, kmPeriode: number, cv: number, electrique: boolean): number {
  return arrondi2(indemniteAnnuelle(kmAvant + kmPeriode, cv, electrique) - indemniteAnnuelle(kmAvant, cv, electrique));
}
