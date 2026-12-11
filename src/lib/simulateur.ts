/**
 * Simulateur de rémunération du président de SASU (assimilé salarié) : salaire vs dividendes.
 * Ordres de grandeur pédagogiques, hypothèses modifiables. Module pur.
 */
import { arrondi2 } from "./format";

export type Hypotheses = {
  /** Cotisations salariales, en part du brut (président : pas d'assurance chômage). */
  tauxSalarial: number;
  /** Cotisations patronales, en part du brut. */
  tauxPatronal: number;
  /** Prélèvement forfaitaire unique sur dividendes (12,8 % IR + 18,6 % prélèvements sociaux en 2026). */
  pfu: number;
  /** Taux réduit d'IS PME applicable (CA < 10 M€, capital libéré et détenu à 75 % par des personnes physiques). */
  isReduit: boolean;
  /** Tranche marginale d'imposition du foyer, appliquée au salaire. */
  tmi: number;
  /** Part du résultat après IS distribuée en dividendes. */
  partDistribuee: number;
};

export const HYPOTHESES_2026: Hypotheses = { tauxSalarial: 0.22, tauxPatronal: 0.42, pfu: 0.314, isReduit: true, tmi: 0.11, partDistribuee: 1 };

export function impotSocietes(base: number, reduit: boolean): number {
  if (base <= 0) return 0;
  if (!reduit) return arrondi2(base * 0.25);
  return arrondi2(Math.min(base, 42500) * 0.15 + Math.max(0, base - 42500) * 0.25);
}

export type Resultat = {
  coutSalaire: number;
  brut: number;
  netSalaire: number;
  cotisations: number;
  irSalaire: number;
  impotSocietes: number;
  dividendesBruts: number;
  prelevementsDividendes: number;
  netDividendes: number;
  resteEnSociete: number;
  enPoche: number;
  prelevementsTotaux: number;
  tauxGlobal: number;
};

/**
 * @param benefice résultat avant rémunération du dirigeant et avant IS
 * @param coutSalaire enveloppe totale consacrée au salaire (brut + cotisations patronales)
 */
export function simuler(benefice: number, coutSalaire: number, h: Hypotheses): Resultat {
  const cout = Math.max(0, Math.min(coutSalaire, Math.max(benefice, 0)));
  const brut = cout / (1 + h.tauxPatronal);
  const netSalaire = brut * (1 - h.tauxSalarial);
  // Net imposable ≈ net + CSG/CRDS non déductibles (~2,9 % du brut), abattement forfaitaire de 10 %
  const irSalaire = (netSalaire + 0.029 * brut) * 0.9 * h.tmi;
  const baseIS = benefice - cout;
  const is = impotSocietes(baseIS, h.isReduit);
  const apresIS = Math.max(0, baseIS - is);
  const dividendesBruts = apresIS * h.partDistribuee;
  const prelevementsDividendes = dividendesBruts * h.pfu;
  const netDividendes = dividendesBruts - prelevementsDividendes;
  const enPoche = netSalaire - irSalaire + netDividendes;
  const prelevementsTotaux = cout - netSalaire + irSalaire + is + prelevementsDividendes;
  return {
    coutSalaire: arrondi2(cout),
    brut: arrondi2(brut),
    netSalaire: arrondi2(netSalaire),
    cotisations: arrondi2(cout - netSalaire),
    irSalaire: arrondi2(irSalaire),
    impotSocietes: is,
    dividendesBruts: arrondi2(dividendesBruts),
    prelevementsDividendes: arrondi2(prelevementsDividendes),
    netDividendes: arrondi2(netDividendes),
    resteEnSociete: arrondi2(apresIS - dividendesBruts),
    enPoche: arrondi2(enPoche),
    prelevementsTotaux: arrondi2(prelevementsTotaux),
    tauxGlobal: benefice > 0 ? prelevementsTotaux / benefice : 0,
  };
}

/** Répartition maximisant le revenu disponible (balayage par pas de 1 %). */
export function meilleureRepartition(benefice: number, h: Hypotheses): Resultat {
  let meilleur = simuler(benefice, 0, h);
  for (let k = 1; k <= 100; k++) {
    const r = simuler(benefice, (benefice * k) / 100, h);
    if (r.enPoche > meilleur.enPoche + 0.005) meilleur = r;
  }
  return meilleur;
}
