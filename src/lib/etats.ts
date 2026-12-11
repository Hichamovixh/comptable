/**
 * États financiers simplifiés depuis les soldes de comptes (PCG).
 * Bilan : soldes cumulés à la date de clôture. Résultat : classes 6/7 de l'exercice.
 */
import { arrondi2 } from "./format";

export type Solde = { compte_num: string; debit: number; credit: number };
export type Rubrique = { libelle: string; montant: number };

const net = (s: Solde) => Number(s.debit) - Number(s.credit); // > 0 débiteur
const somme = (soldes: Solde[], filtre: (c: string) => boolean, sens: 1 | -1) =>
  arrondi2(soldes.filter((s) => filtre(s.compte_num)).reduce((t, s) => t + sens * net(s), 0));
const pre = (...p: string[]) => (c: string) => p.some((x) => c.startsWith(x));

export function compteDeResultat(soldes: Solde[]) {
  const produitsExploitation: Rubrique[] = [
    { libelle: "Ventes de marchandises", montant: somme(soldes, pre("707"), -1) },
    { libelle: "Production vendue (services)", montant: somme(soldes, pre("706", "708", "704", "705"), -1) },
    { libelle: "Autres produits", montant: somme(soldes, pre("71", "72", "74", "75", "78"), -1) },
  ];
  const chargesExploitation: Rubrique[] = [
    { libelle: "Achats de marchandises", montant: somme(soldes, pre("607"), 1) },
    { libelle: "Achats de matières et approvisionnements", montant: somme(soldes, pre("601", "602"), 1) },
    { libelle: "Autres achats et charges externes", montant: somme(soldes, pre("603", "604", "605", "606", "608", "609", "61", "62"), 1) },
    { libelle: "Impôts, taxes et versements assimilés", montant: somme(soldes, pre("63"), 1) },
    { libelle: "Rémunérations", montant: somme(soldes, pre("641", "642", "643", "644"), 1) },
    { libelle: "Charges sociales", montant: somme(soldes, pre("645", "646", "647", "648"), 1) },
    { libelle: "Dotations aux amortissements et provisions", montant: somme(soldes, pre("68"), 1) },
    { libelle: "Autres charges", montant: somme(soldes, pre("65"), 1) },
  ];
  const tot = (r: Rubrique[]) => arrondi2(r.reduce((t, x) => t + x.montant, 0));
  const exploitation = arrondi2(tot(produitsExploitation) - tot(chargesExploitation));
  const financier = arrondi2(somme(soldes, pre("76"), -1) - somme(soldes, pre("66"), 1));
  const exceptionnel = arrondi2(somme(soldes, pre("77"), -1) - somme(soldes, pre("67"), 1));
  const impot = somme(soldes, pre("69"), 1);
  const resultat = arrondi2(exploitation + financier + exceptionnel - impot);
  return {
    produitsExploitation,
    chargesExploitation,
    totalProduitsExploitation: tot(produitsExploitation),
    totalChargesExploitation: tot(chargesExploitation),
    exploitation,
    produitsFinanciers: somme(soldes, pre("76"), -1),
    chargesFinancieres: somme(soldes, pre("66"), 1),
    financier,
    exceptionnel,
    impot,
    resultat,
  };
}

/**
 * @param cumul   soldes cumulés depuis l'origine jusqu'à la clôture
 * @param exercice soldes de l'exercice (pour isoler le résultat de l'exercice)
 */
export function bilan(cumul: Solde[], exercice: Solde[]) {
  const parCompte = (filtre: (c: string) => boolean) => cumul.filter((s) => filtre(s.compte_num));
  const debiteurs = (f: (c: string) => boolean) => arrondi2(parCompte(f).reduce((t, s) => t + Math.max(0, net(s)), 0));
  const crediteurs = (f: (c: string) => boolean) => arrondi2(parCompte(f).reduce((t, s) => t + Math.max(0, -net(s)), 0));

  const immoBrut = somme(cumul, (c) => /^2[0-7]/.test(c), 1);
  const amort = somme(cumul, pre("28", "29"), -1);
  const actif: Rubrique[] = [
    { libelle: "Immobilisations (nettes)", montant: arrondi2(immoBrut - amort) },
    { libelle: "Stocks", montant: somme(cumul, pre("3"), 1) },
    { libelle: "Créances clients", montant: debiteurs(pre("41")) },
    { libelle: "Autres créances (TVA, État, associés…)", montant: debiteurs((c) => c.startsWith("4") && !c.startsWith("41")) },
    { libelle: "Disponibilités", montant: debiteurs(pre("5")) },
  ];

  const resultatExercice = compteDeResultat(exercice).resultat;
  const resultatCumule = arrondi2(somme(cumul, pre("6", "7"), -1));
  const passif: Rubrique[] = [
    { libelle: "Capital", montant: somme(cumul, pre("101", "108"), -1) },
    { libelle: "Réserves et report à nouveau", montant: somme(cumul, pre("104", "105", "106", "11"), -1) },
    // Résultat des exercices passés pas encore affecté : classes 6/7 antérieures + compte 12x (soldé par l'affectation)
    { libelle: "Résultats antérieurs non affectés", montant: arrondi2(resultatCumule - resultatExercice + somme(cumul, pre("12"), -1)) },
    { libelle: "Résultat de l'exercice", montant: resultatExercice },
    { libelle: "Provisions et subventions", montant: somme(cumul, pre("13", "14", "15"), -1) },
    { libelle: "Emprunts et dettes financières", montant: somme(cumul, pre("16", "17"), -1) },
    { libelle: "Dettes fournisseurs", montant: crediteurs(pre("40")) },
    { libelle: "Dettes fiscales et sociales", montant: crediteurs(pre("42", "43", "44")) },
    { libelle: "Autres dettes (associés, clients créditeurs…)", montant: crediteurs((c) => c.startsWith("4") && !/^4[01234]/.test(c)) },
    { libelle: "Concours bancaires", montant: crediteurs(pre("5")) },
  ];
  // Fournisseurs débiteurs / dettes fiscales débitrices sont en « autres créances » ; clients créditeurs en « autres dettes »
  const passifCorrige = passif.map((r) =>
    r.libelle.startsWith("Autres dettes") ? { ...r, montant: arrondi2(r.montant + crediteurs(pre("41"))) } : r,
  );
  const totalActif = arrondi2(actif.reduce((t, x) => t + x.montant, 0));
  const totalPassif = arrondi2(passifCorrige.reduce((t, x) => t + x.montant, 0));
  return { actif, passif: passifCorrige, totalActif, totalPassif, equilibre: Math.abs(totalActif - totalPassif) < 0.01 };
}
