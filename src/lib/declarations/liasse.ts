/**
 * Liasse simplifiée (régime réel simplifié, IS) : 2033-A (bilan), 2033-B (compte de résultat et résultat
 * fiscal), 2033-C (immobilisations et amortissements), 2033-D (provisions et déficits) et récapitulatif
 * 2065 / 2572 (IS au taux réduit puis normal, acomptes, solde). Calcul depuis les soldes de comptes (PCG).
 * Module pur.
 */
import { compteDeResultat } from "../etats";
import { arrondi2 } from "../format";
import { correspondance, FORMULAIRES, type Formulaire, type Repere } from "./correspondance";
import { calculerIS, dureeMois, soldeIS, type CalculIS, type Exercice, type Solde2572 } from "./is";
import type { Cadre, Controle, Declaration, LigneDeclaration, Mouvement, Solde, Source } from "./types";

/** Natures des réintégrations / déductions saisies (codes stockés en base). */
export const NATURES_AJUSTEMENT = {
  reintegration: {
    amendes: "Amendes et pénalités non déductibles",
    remunerations: "Rémunérations et avantages personnels non déductibles",
    amortissements: "Amortissements excédentaires (véhicules de tourisme…)",
    provisions: "Provisions et charges à payer non déductibles",
    quote_part: "Quote-part de frais et charges non déductible",
    tvs: "Taxes non déductibles (taxes sur véhicules…)",
    autre_reintegration: "Autre réintégration",
  },
  deduction: {
    exonerations: "Exonérations et abattements",
    autre_deduction: "Autre déduction",
  },
} as const;

export type SensAjustement = keyof typeof NATURES_AJUSTEMENT;
export type Ajustement = { id?: string; sens: SensAjustement; nature: string; libelle: string; montant: number };

export type ParametresLiasse = {
  /** Conditions du taux réduit PME remplies (CA < 10 M€, capital entièrement libéré, détenu à 75 % au moins par des personnes physiques). */
  tauxReduit: boolean;
  /** Déficits restant à reporter à l'ouverture de l'exercice. */
  deficitsAnterieurs: number;
  /** Crédits et réductions d'impôt imputables sur l'IS (CIR, mécénat…). */
  creditsImpot: number;
  /** Acomptes d'IS réellement versés (null : acomptes calculés). */
  acomptesVerses: number | null;
};

export const PARAMETRES_DEFAUT: ParametresLiasse = { tauxReduit: true, deficitsAnterieurs: 0, creditsImpot: 0, acomptesVerses: null };

export type EntreeLiasse = {
  exercice: Exercice;
  /** Soldes cumulés depuis l'origine jusqu'à la veille de l'exercice. */
  soldesAvant: Solde[];
  /** Mouvements de l'exercice par compte et journal (AN = reprise de balance). */
  mouvements: Mouvement[];
  ajustements: Ajustement[];
  parametres: ParametresLiasse;
  /** Acomptes calculés pour l'exercice (utilisés si parametres.acomptesVerses est null). */
  acomptesCalcules: number;
  millesime?: number;
};

export type Liasse = {
  a: Declaration;
  b: Declaration;
  c: Declaration;
  d: Declaration;
  recap: Declaration;
  resultatComptable: number;
  resultatFiscal: number;
  deficitsImputes: number;
  deficitsFin: number;
  is: CalculIS;
  solde: Solde2572;
  controles: Controle[];
};

const net = (s: Solde) => Number(s.debit) - Number(s.credit);
const commence = (...p: string[]) => (c: string) => p.some((x) => c.startsWith(x));

/** Soldes cumulés (avant + mouvements de l'exercice), un par compte. */
export function cumuler(avant: Solde[], mouvements: Mouvement[]): Solde[] {
  const m = new Map<string, { debit: number; credit: number }>();
  for (const s of [...avant, ...mouvements]) {
    const x = m.get(s.compte_num) ?? { debit: 0, credit: 0 };
    x.debit = arrondi2(x.debit + Number(s.debit));
    x.credit = arrondi2(x.credit + Number(s.credit));
    m.set(s.compte_num, x);
  }
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([compte_num, v]) => ({ compte_num, ...v }));
}

function soldesExercice(mouvements: Mouvement[]): Solde[] {
  return cumuler([], mouvements);
}

type Selection = { montant: number; sources: Source[] };

/** Somme signée (sens 1 : débit − crédit ; −1 : crédit − débit) des comptes retenus, avec le détail. */
function selection(soldes: Solde[], filtre: (c: string) => boolean, sens: 1 | -1, quePositifs = false): Selection {
  const sources: Source[] = [];
  let total = 0;
  for (const s of soldes) {
    if (!filtre(s.compte_num)) continue;
    const v = arrondi2(sens * net(s));
    if (quePositifs && v <= 0) continue;
    if (Math.abs(v) < 0.005) continue;
    total += v;
    sources.push({ compte: s.compte_num, libelle: `Compte ${s.compte_num}`, montant: v });
  }
  return { montant: arrondi2(total), sources };
}

function declaration(formulaire: Formulaire, exercice: Exercice, cadres: Cadre[], controles: Controle[], millesime?: number): Declaration {
  const corr = correspondance(millesime);
  return {
    formulaire,
    cerfa: FORMULAIRES[formulaire].cerfa,
    titre: FORMULAIRES[formulaire].titre,
    millesime: corr.millesime,
    correspondanceExacte: corr.exacte,
    periode: { debut: exercice.debut, fin: exercice.fin, libelle: `Exercice du ${exercice.debut} au ${exercice.fin}` },
    cadres,
    controles,
  };
}

function fabrique<K extends string>(reperes: Record<K, Repere>) {
  return (cle: K, montant: number, sources: Source[] = [], options: Partial<LigneDeclaration> = {}): LigneDeclaration => ({
    cle,
    ligne: reperes[cle].ligne,
    case: reperes[cle].case,
    libelle: reperes[cle].libelle,
    base: null,
    montant: arrondi2(montant),
    sources,
    ...options,
  });
}

// ---------------------------------------------------------------------------------------------
// 2033-B : compte de résultat simplifié
// ---------------------------------------------------------------------------------------------
type RegleCR = { cle: string; filtre: (c: string) => boolean; sens: 1 | -1 };

const PRODUITS: RegleCR[] = [
  { cle: "ventes_marchandises", filtre: commence("707", "7097"), sens: -1 },
  { cle: "production_biens", filtre: commence("701", "702", "703", "7091", "7092", "7093"), sens: -1 },
  { cle: "production_services", filtre: commence("704", "705", "706", "708", "7094", "7095", "7096", "7098"), sens: -1 },
  { cle: "production_stockee", filtre: commence("71"), sens: -1 },
  { cle: "production_immobilisee", filtre: commence("72", "73"), sens: -1 },
  { cle: "subventions", filtre: commence("74"), sens: -1 },
  { cle: "autres_produits", filtre: commence("75", "781", "791"), sens: -1 },
];
const CHARGES: RegleCR[] = [
  { cle: "achats_marchandises", filtre: commence("607", "6087", "6097"), sens: 1 },
  { cle: "variation_stock_marchandises", filtre: commence("6037"), sens: 1 },
  { cle: "achats_matieres", filtre: commence("601", "602", "6081", "6082", "6091", "6092"), sens: 1 },
  { cle: "variation_stock_matieres", filtre: (c) => c.startsWith("603") && !c.startsWith("6037"), sens: 1 },
  { cle: "autres_charges_externes", filtre: (c) => (c.startsWith("60") && !/^60(1|2|3|7|81|82|87|91|92|97)/.test(c)) || c.startsWith("61") || c.startsWith("62"), sens: 1 },
  { cle: "impots_taxes", filtre: commence("63"), sens: 1 },
  { cle: "remunerations", filtre: commence("641", "642", "643", "644"), sens: 1 },
  { cle: "charges_sociales", filtre: commence("645", "646", "647", "648"), sens: 1 },
  { cle: "dotations_amortissements", filtre: commence("6811", "6812"), sens: 1 },
  { cle: "dotations_provisions", filtre: (c) => c.startsWith("681") && !c.startsWith("6811") && !c.startsWith("6812"), sens: 1 },
  { cle: "autres_charges", filtre: commence("65"), sens: 1 },
];
const FINANCIER_EXCEPTIONNEL: RegleCR[] = [
  { cle: "produits_financiers", filtre: commence("76", "786", "796"), sens: -1 },
  { cle: "produits_exceptionnels", filtre: commence("77", "787", "797"), sens: -1 },
  { cle: "charges_financieres", filtre: commence("66", "686"), sens: 1 },
  { cle: "charges_exceptionnelles", filtre: commence("67", "687"), sens: 1 },
  { cle: "impot_benefices", filtre: commence("69"), sens: 1 },
];

// ---------------------------------------------------------------------------------------------
// 2033-A : bilan simplifié (chaque compte est classé une seule fois : le bilan s'équilibre par construction)
// ---------------------------------------------------------------------------------------------
type RegleBilan = { cle: string; brut: (c: string) => boolean; amort?: (c: string) => boolean };

const ACTIF_IMMOBILISE: RegleBilan[] = [
  { cle: "fonds_commercial", brut: commence("207"), amort: commence("2807", "2907") },
  { cle: "immo_incorporelles", brut: (c) => c.startsWith("20") && !c.startsWith("207"), amort: (c) => (c.startsWith("280") && !c.startsWith("2807")) || (c.startsWith("290") && !c.startsWith("2907")) },
  { cle: "immo_corporelles", brut: commence("21", "22", "23", "24", "25"), amort: commence("281", "282", "291", "292", "293") },
  { cle: "immo_financieres", brut: commence("26", "27"), amort: commence("296", "297") },
];
const STOCKS: RegleBilan[] = [
  { cle: "stocks_marchandises", brut: commence("37"), amort: commence("397") },
  { cle: "stocks_matieres", brut: (c) => c.startsWith("3") && !c.startsWith("37") && !c.startsWith("39"), amort: (c) => c.startsWith("39") && !c.startsWith("397") },
];

export function preparerLiasse(e: EntreeLiasse): Liasse {
  const corr = correspondance(e.millesime);
  const controles: Controle[] = [];
  const exo = soldesExercice(e.mouvements);
  const cumul = cumuler(e.soldesAvant, e.mouvements);

  // ---------------- 2033-B ----------------
  const lB = fabrique(corr["2033-B"]);
  const pris = new Set<string>();
  const ligneCR = (r: RegleCR) => {
    const s = selection(exo, (c) => !pris.has(c) && r.filtre(c), r.sens);
    for (const x of s.sources) pris.add(x.compte);
    return lB(r.cle as never, s.montant, s.sources);
  };
  const lignesProduits = PRODUITS.map(ligneCR);
  const lignesCharges = CHARGES.map(ligneCR);
  const lignesFinExc = FINANCIER_EXCEPTIONNEL.map(ligneCR);
  const nonClasses = exo.filter((s) => /^[67]/.test(s.compte_num) && !pris.has(s.compte_num) && Math.abs(net(s)) >= 0.005);
  for (const s of nonClasses) {
    const produit = s.compte_num.startsWith("7");
    const cible = produit ? lignesProduits.find((l) => l.cle === "autres_produits")! : lignesCharges.find((l) => l.cle === "autres_charges")!;
    const v = arrondi2(produit ? -net(s) : net(s));
    cible.montant = arrondi2(cible.montant + v);
    cible.sources.push({ compte: s.compte_num, libelle: `Compte ${s.compte_num} (non classé, rattaché ici)`, montant: v });
    controles.push({ niveau: "alerte", message: `Compte ${s.compte_num} sans rubrique précise : rattaché à « ${cible.libelle} ».` });
  }
  const totalProduits = arrondi2(lignesProduits.reduce((t, l) => t + l.montant, 0));
  const totalCharges = arrondi2(lignesCharges.reduce((t, l) => t + l.montant, 0));
  const resultatExploitation = arrondi2(totalProduits - totalCharges);
  const fe = (cle: string) => lignesFinExc.find((l) => l.cle === cle)!.montant;
  const resultatComptable = arrondi2(resultatExploitation + fe("produits_financiers") + fe("produits_exceptionnels") - fe("charges_financieres") - fe("charges_exceptionnelles") - fe("impot_benefices"));
  const crApp = compteDeResultat(exo).resultat;
  controles.push(
    Math.abs(crApp - resultatComptable) < 0.01
      ? { niveau: "ok", message: `Résultat comptable ${resultatComptable.toFixed(2)} € identique au compte de résultat de l'application.` }
      : { niveau: "erreur", message: `Résultat 2033-B ${resultatComptable.toFixed(2)} € ≠ compte de résultat de l'application ${crApp.toFixed(2)} €.` },
  );

  // Réintégrations et déductions : automatiques (IS, amendes 6712) + saisies
  const reint = new Map<string, Selection>();
  const ajouter = (cle: string, montant: number, source: Source) => {
    if (Math.abs(montant) < 0.005) return;
    const x = reint.get(cle) ?? { montant: 0, sources: [] };
    x.montant = arrondi2(x.montant + montant);
    x.sources.push(source);
    reint.set(cle, x);
  };
  const impotNet = fe("impot_benefices");
  if (impotNet > 0) ajouter("reint_is", impotNet, { compte: "695", libelle: "Impôt sur les sociétés comptabilisé (non déductible)", montant: impotNet });
  if (impotNet < 0) ajouter("ded_diverses", -impotNet, { compte: "699", libelle: "Produit d'impôt (report en arrière) non imposable", montant: -impotNet });
  const amendes = selection(exo, commence("6712"), 1);
  for (const s of amendes.sources) ajouter("reint_amendes", s.montant, { ...s, libelle: `Pénalités et amendes fiscales et pénales (${s.compte})` });
  const CIBLE: Record<string, string> = {
    amendes: "reint_amendes",
    remunerations: "reint_remunerations",
    amortissements: "reint_amortissements",
    provisions: "reint_provisions",
    quote_part: "reint_diverses",
    tvs: "reint_diverses",
    autre_reintegration: "reint_diverses",
    exonerations: "ded_exonerations",
    autre_deduction: "ded_diverses",
  };
  for (const a of e.ajustements) {
    const cle = CIBLE[a.nature] ?? (a.sens === "reintegration" ? "reint_diverses" : "ded_diverses");
    const attendu = cle.startsWith("reint") ? "reintegration" : "deduction";
    if (attendu !== a.sens) controles.push({ niveau: "alerte", message: `Saisie « ${a.libelle} » : nature ${a.nature} incohérente avec le sens ${a.sens}, classée en ${a.sens === "reintegration" ? "réintégration diverse" : "déduction diverse"}.` });
    const cleFinale = attendu === a.sens ? cle : a.sens === "reintegration" ? "reint_diverses" : "ded_diverses";
    ajouter(cleFinale, Number(a.montant), { compte: "saisie", libelle: a.libelle, montant: arrondi2(Number(a.montant)) });
  }
  const clesReint = ["reint_remunerations", "reint_amortissements", "reint_provisions", "reint_amendes", "reint_is", "reint_diverses"] as const;
  const clesDed = ["ded_exonerations", "ded_diverses"] as const;
  const lignesReint = clesReint.map((k) => lB(k, reint.get(k)?.montant ?? 0, reint.get(k)?.sources ?? [], { saisi: (reint.get(k)?.sources ?? []).some((s) => s.compte === "saisie") }));
  const lignesDed = clesDed.map((k) => lB(k, reint.get(k)?.montant ?? 0, reint.get(k)?.sources ?? [], { saisi: (reint.get(k)?.sources ?? []).some((s) => s.compte === "saisie") }));
  const totalReint = arrondi2(lignesReint.reduce((t, l) => t + l.montant, 0));
  const totalDed = arrondi2(lignesDed.reduce((t, l) => t + l.montant, 0));
  const avantDeficits = arrondi2(resultatComptable + totalReint - totalDed);
  const deficitsDebut = Math.max(0, arrondi2(e.parametres.deficitsAnterieurs));
  const plafondImputation = avantDeficits > 1_000_000 ? 1_000_000 + (avantDeficits - 1_000_000) * 0.5 : avantDeficits;
  const deficitsImputes = avantDeficits > 0 ? arrondi2(Math.min(deficitsDebut, plafondImputation)) : 0;
  const beneficeFiscal = avantDeficits > 0 ? arrondi2(avantDeficits - deficitsImputes) : 0;
  const deficitFiscal = avantDeficits < 0 ? arrondi2(-avantDeficits) : 0;
  const deficitsFin = arrondi2(deficitsDebut - deficitsImputes + deficitFiscal);
  if (deficitsDebut > 0 && avantDeficits > 1_000_000) {
    controles.push({ niveau: "info", message: "Imputation des déficits plafonnée à 1 000 000 € + 50 % du bénéfice excédentaire." });
  }

  const b = declaration("2033-B", e.exercice, [
    { titre: "Produits d'exploitation", lignes: [...lignesProduits, lB("total_produits", totalProduits, [], { total: true })] },
    { titre: "Charges d'exploitation", lignes: [...lignesCharges, lB("total_charges", totalCharges, [], { total: true }), lB("resultat_exploitation", resultatExploitation, [], { total: true })] },
    { titre: "Financier, exceptionnel et impôt", lignes: [...lignesFinExc, lB("resultat_comptable", resultatComptable, [], { total: true })] },
    { titre: "Réintégrations", lignes: [...lignesReint, lB("total_reintegrations", totalReint, [], { total: true })] },
    { titre: "Déductions", lignes: [...lignesDed, lB("total_deductions", totalDed, [], { total: true })] },
    {
      titre: "Résultat fiscal",
      lignes: [
        lB("resultat_avant_deficits", avantDeficits, [], { total: true }),
        lB("deficits_imputes", deficitsImputes, deficitsImputes > 0 ? [{ compte: "saisie", libelle: "Déficits antérieurs reportables (paramètre)", montant: deficitsImputes }] : [], { saisi: deficitsImputes > 0 }),
        lB("benefice_fiscal", beneficeFiscal, [], { total: true }),
        lB("deficit_fiscal", deficitFiscal, [], { total: true }),
      ],
    },
  ], [], e.millesime);

  // ---------------- 2033-A ----------------
  const lA = fabrique(corr["2033-A"]);
  const utilises = new Set<string>();
  const prendre = (filtre: (c: string) => boolean, sens: 1 | -1, quePositifs = false) => {
    const s = selection(cumul, (c) => !utilises.has(c) && filtre(c), sens, quePositifs);
    for (const x of s.sources) utilises.add(x.compte);
    return s;
  };
  const ligneActif = (r: RegleBilan) => {
    const brut = prendre(r.brut, 1);
    const amort = r.amort ? prendre(r.amort, -1) : { montant: 0, sources: [] };
    return lA(r.cle as never, arrondi2(brut.montant - amort.montant), [...brut.sources, ...amort.sources.map((s) => ({ ...s, montant: -s.montant, libelle: `${s.libelle} (amortissement / dépréciation)` }))], { base: brut.montant });
  };
  const immo = ACTIF_IMMOBILISE.map(ligneActif);
  const stocks = STOCKS.map(ligneActif);
  // Comptes de tiers et financiers : classés selon le sens de leur solde
  const avancesVersees = prendre(commence("409"), 1, true);
  const clientsDep = prendre(commence("491"), -1);
  const clients = prendre((c) => c.startsWith("41") && !c.startsWith("419"), 1, true);
  const cca = prendre(commence("486"), 1);
  const pca = prendre(commence("487"), -1);
  const vmpDep = prendre(commence("59"), -1);
  const vmp = prendre(commence("50"), 1, true);
  const dispo = prendre(commence("5"), 1, true);
  const autresCreances = prendre((c) => c.startsWith("4") && !c.startsWith("49"), 1, true);
  const autresDep = prendre(commence("49"), -1);
  const lignesCirculant: LigneDeclaration[] = [
    ...stocks,
    lA("avances_versees", avancesVersees.montant, avancesVersees.sources),
    lA("creances_clients", arrondi2(clients.montant - clientsDep.montant), [...clients.sources, ...clientsDep.sources.map((s) => ({ ...s, montant: -s.montant }))]),
    lA("autres_creances", arrondi2(autresCreances.montant - autresDep.montant), [...autresCreances.sources, ...autresDep.sources.map((s) => ({ ...s, montant: -s.montant }))]),
    lA("vmp", arrondi2(vmp.montant - vmpDep.montant), [...vmp.sources, ...vmpDep.sources.map((s) => ({ ...s, montant: -s.montant }))]),
    lA("disponibilites", dispo.montant, dispo.sources),
    lA("charges_constatees_avance", cca.montant, cca.sources),
  ];
  const totalImmo = arrondi2(immo.reduce((t, l) => t + l.montant, 0));
  const totalCirculant = arrondi2(lignesCirculant.reduce((t, l) => t + l.montant, 0));
  const totalActif = arrondi2(totalImmo + totalCirculant);

  const capital = prendre(commence("101", "104", "108", "109"), -1);
  const ecarts = prendre(commence("105", "107"), -1);
  const reserveLegale = prendre(commence("1061"), -1);
  const reservesReglementees = prendre(commence("1062", "1064"), -1);
  const autresReserves = prendre(commence("106"), -1);
  const report = prendre(commence("11"), -1);
  const resultatsAnterieurs = prendre((c) => /^[67]/.test(c) || c.startsWith("12"), -1);
  const anterieursNonAffectes = arrondi2(resultatsAnterieurs.montant - resultatComptable);
  if (Math.abs(anterieursNonAffectes) >= 0.01) {
    controles.push({ niveau: "alerte", message: `Résultats antérieurs non encore affectés (${anterieursNonAffectes.toFixed(2)} €) présentés en report à nouveau : enregistrez l'affectation du résultat (Bilan & clôture).` });
  }
  const provReglementees = prendre(commence("13", "14"), -1);
  const provRisques = prendre(commence("15"), -1);
  const emprunts = prendre((c) => c.startsWith("16") || c.startsWith("17") || c.startsWith("18") || c.startsWith("5"), -1);
  const avancesRecues = prendre((c) => c.startsWith("41"), -1);
  const fournisseurs = prendre(commence("40"), -1);
  const autresDettes = prendre((c) => c.startsWith("4"), -1);
  const autresComptes = selection(cumul, (c) => !utilises.has(c) && !/^[67]/.test(c), 1);
  if (autresComptes.sources.length > 0) {
    controles.push({ niveau: "alerte", message: `Comptes non classés au bilan : ${autresComptes.sources.map((s) => s.compte).join(", ")} (rattachés aux autres créances).` });
  }
  const lignesCapitaux: LigneDeclaration[] = [
    lA("capital", capital.montant, capital.sources),
    lA("ecarts_reevaluation", ecarts.montant, ecarts.sources),
    lA("reserve_legale", reserveLegale.montant, reserveLegale.sources),
    lA("reserves_reglementees", reservesReglementees.montant, reservesReglementees.sources),
    lA("autres_reserves", autresReserves.montant, autresReserves.sources),
    lA("report_a_nouveau", arrondi2(report.montant + anterieursNonAffectes), [
      ...report.sources,
      ...(Math.abs(anterieursNonAffectes) >= 0.01 ? [{ compte: "12 / 6-7", libelle: "Résultats antérieurs non affectés", montant: anterieursNonAffectes }] : []),
    ]),
    lA("resultat", resultatComptable, [{ compte: "6 / 7", libelle: "Résultat de l'exercice (2033-B, ligne 310)", montant: resultatComptable }]),
    lA("provisions_reglementees", provReglementees.montant, provReglementees.sources),
  ];
  const totalCapitaux = arrondi2(lignesCapitaux.reduce((t, l) => t + l.montant, 0));
  const lignesDettes: LigneDeclaration[] = [
    lA("emprunts", emprunts.montant, emprunts.sources),
    lA("avances_recues", avancesRecues.montant, avancesRecues.sources),
    lA("fournisseurs", fournisseurs.montant, fournisseurs.sources),
    lA("autres_dettes", autresDettes.montant, autresDettes.sources),
    lA("produits_constates_avance", pca.montant, pca.sources),
  ];
  const totalDettes = arrondi2(lignesDettes.reduce((t, l) => t + l.montant, 0));
  const totalPassif = arrondi2(totalCapitaux + provRisques.montant + totalDettes);
  const totalActifCorrige = arrondi2(totalActif + autresComptes.montant);
  if (autresComptes.sources.length > 0) {
    const autres = lignesCirculant.find((l) => l.cle === "autres_creances")!;
    autres.montant = arrondi2(autres.montant + autresComptes.montant);
    autres.sources.push(...autresComptes.sources);
  }
  const equilibre = Math.abs(totalActifCorrige - totalPassif) < 0.01;
  controles.push(
    equilibre
      ? { niveau: "ok", message: `Bilan équilibré : ${totalPassif.toFixed(2)} €.` }
      : { niveau: "erreur", message: `Bilan déséquilibré : actif ${totalActifCorrige.toFixed(2)} €, passif ${totalPassif.toFixed(2)} €.` },
  );
  const a = declaration("2033-A", e.exercice, [
    { titre: "Actif immobilisé (net)", lignes: [...immo, lA("total_actif_immobilise", totalImmo, [], { total: true })] },
    {
      titre: "Actif circulant",
      lignes: [...lignesCirculant, lA("total_actif_circulant", arrondi2(totalCirculant + autresComptes.montant), [], { total: true }), lA("total_actif", totalActifCorrige, [], { total: true })],
    },
    { titre: "Capitaux propres", lignes: [...lignesCapitaux, lA("total_capitaux_propres", totalCapitaux, [], { total: true })] },
    { titre: "Provisions", lignes: [lA("provisions_risques", provRisques.montant, provRisques.sources)] },
    { titre: "Dettes", lignes: [...lignesDettes, lA("total_dettes", totalDettes, [], { total: true }), lA("total_passif", totalPassif, [], { total: true })] },
  ], [], e.millesime);

  // ---------------- 2033-C ----------------
  const lC = fabrique(corr["2033-C"]);
  const tableau = (filtre: (c: string) => boolean, sensBrut: 1 | -1) => {
    const avant = selection(e.soldesAvant, filtre, sensBrut).montant;
    const reprise = arrondi2(e.mouvements.filter((m) => filtre(m.compte_num) && m.journal_code === "AN").reduce((t, m) => t + sensBrut * (Number(m.debit) - Number(m.credit)), 0));
    const hors = e.mouvements.filter((m) => filtre(m.compte_num) && m.journal_code !== "AN");
    const augmentations = arrondi2(hors.reduce((t, m) => t + Number(sensBrut === 1 ? m.debit : m.credit), 0));
    const diminutions = arrondi2(hors.reduce((t, m) => t + Number(sensBrut === 1 ? m.credit : m.debit), 0));
    const debut = arrondi2(avant + reprise);
    const fin = arrondi2(debut + augmentations - diminutions);
    const sources: Source[] = [
      { compte: "début", libelle: "Valeur au début de l'exercice", montant: debut },
      { compte: "augmentations", libelle: sensBrut === 1 ? "Acquisitions de l'exercice" : "Dotations de l'exercice", montant: augmentations },
      { compte: "diminutions", libelle: sensBrut === 1 ? "Cessions / sorties" : "Reprises / sorties", montant: diminutions },
    ];
    return { debut, augmentations, diminutions, fin, sources };
  };
  const incorp = tableau(commence("20"), 1);
  const corpo = tableau(commence("21", "22", "23", "24", "25"), 1);
  const finan = tableau(commence("26", "27"), 1);
  const amIncorp = tableau(commence("280"), -1);
  const amCorpo = tableau(commence("281", "282"), -1);
  const totalBrut = arrondi2(incorp.fin + corpo.fin + finan.fin);
  const totalAmort = arrondi2(amIncorp.fin + amCorpo.fin);
  const dotationsCompta = selection(exo, commence("6811", "6812"), 1).montant;
  const dotationsTableau = arrondi2(amIncorp.augmentations + amCorpo.augmentations);
  controles.push(
    Math.abs(dotationsCompta - dotationsTableau) < 0.01
      ? { niveau: "ok", message: `Dotations aux amortissements cohérentes (2033-B / 2033-C) : ${dotationsCompta.toFixed(2)} €.` }
      : { niveau: "alerte", message: `Dotations comptabilisées (68) ${dotationsCompta.toFixed(2)} € ≠ augmentations des amortissements (28) ${dotationsTableau.toFixed(2)} €.` },
  );
  const c = declaration("2033-C", e.exercice, [
    {
      titre: "I — Immobilisations (valeur brute en fin d'exercice ; base = début)",
      lignes: [
        lC("incorporelles", incorp.fin, incorp.sources, { base: incorp.debut }),
        lC("corporelles", corpo.fin, corpo.sources, { base: corpo.debut }),
        lC("financieres", finan.fin, finan.sources, { base: finan.debut }),
        lC("total_brut", totalBrut, [], { total: true, base: arrondi2(incorp.debut + corpo.debut + finan.debut) }),
      ],
    },
    {
      titre: "II — Amortissements (cumul en fin d'exercice ; base = début)",
      lignes: [
        lC("amort_incorporelles", amIncorp.fin, amIncorp.sources, { base: amIncorp.debut }),
        lC("amort_corporelles", amCorpo.fin, amCorpo.sources, { base: amCorpo.debut }),
        lC("total_amortissements", totalAmort, [], { total: true, base: arrondi2(amIncorp.debut + amCorpo.debut) }),
      ],
    },
  ], [], e.millesime);

  // ---------------- 2033-D ----------------
  const lD = fabrique(corr["2033-D"]);
  const prov = tableau((x) => /^(15|29|39|49|59)/.test(x), -1);
  const d = declaration("2033-D", e.exercice, [
    {
      titre: "I — Provisions et dépréciations",
      lignes: [
        lD("provisions_debut", prov.debut, prov.sources.slice(0, 1)),
        lD("provisions_dotations", prov.augmentations, prov.sources.slice(1, 2)),
        lD("provisions_reprises", prov.diminutions, prov.sources.slice(2, 3)),
        lD("provisions_fin", prov.fin, [], { total: true }),
      ],
    },
    {
      titre: "II — Déficits reportables",
      lignes: [
        lD("deficits_debut", deficitsDebut, deficitsDebut > 0 ? [{ compte: "saisie", libelle: "Déficits restant à reporter (paramètre de l'exercice)", montant: deficitsDebut }] : [], { saisi: true }),
        lD("deficits_imputes", deficitsImputes),
        lD("deficit_exercice", deficitFiscal),
        lD("deficits_fin", deficitsFin, [], { total: true }),
      ],
    },
  ], [], e.millesime);

  // ---------------- 2065 / 2572 ----------------
  const lR = fabrique(corr["2065"]);
  const duree = dureeMois(e.exercice);
  const is = calculerIS(beneficeFiscal, e.parametres.tauxReduit, duree);
  const creditsImpot = Math.max(0, arrondi2(e.parametres.creditsImpot));
  const acomptes = e.parametres.acomptesVerses === null ? arrondi2(e.acomptesCalcules) : Math.max(0, arrondi2(e.parametres.acomptesVerses));
  const solde = soldeIS(is.total, Math.min(creditsImpot, is.total), acomptes, e.exercice.fin);
  if (creditsImpot > is.total) controles.push({ niveau: "info", message: `Crédits d'impôt (${creditsImpot.toFixed(2)} €) supérieurs à l'IS : l'excédent est reportable ou remboursable selon le crédit.` });
  if (duree !== 12) controles.push({ niveau: "info", message: `Exercice de ${duree} mois : plafond du taux réduit proratisé à ${is.plafondTauxReduit} €.` });
  if (impotNet > 0 && Math.abs(impotNet - is.total) >= 1) {
    controles.push({ niveau: "alerte", message: `IS comptabilisé (${impotNet.toFixed(2)} €) ≠ IS calculé sur le résultat fiscal (${is.total.toFixed(2)} €) : ajustez l'écriture d'IS avant la clôture.` });
  }
  const recap = declaration("2065", e.exercice, [
    {
      titre: "Résultat fiscal",
      lignes: [
        lR("benefice", beneficeFiscal, [{ compte: "2033-B", libelle: "Ligne 370", montant: beneficeFiscal }], { total: true }),
        lR("deficit", deficitFiscal, [{ compte: "2033-B", libelle: "Ligne 372", montant: deficitFiscal }]),
      ],
    },
    {
      titre: "Impôt sur les sociétés",
      lignes: [
        lR("base_taux_reduit", is.baseTauxReduit, [], { saisi: !e.parametres.tauxReduit }),
        lR("is_taux_reduit", is.isTauxReduit),
        lR("base_taux_normal", is.baseTauxNormal),
        lR("is_taux_normal", is.isTauxNormal),
        lR("is_total", is.total, [], { total: true }),
      ],
    },
    {
      titre: "Relevé de solde (2572)",
      lignes: [
        lR("credits_impot", solde.creditsImpot, [], { saisi: true }),
        lR("acomptes_verses", acomptes, [], { saisi: e.parametres.acomptesVerses !== null }),
        lR("solde", solde.solde, [], { total: true }),
        lR("excedent", solde.excedent),
      ],
    },
  ], [], e.millesime);

  return {
    a,
    b,
    c,
    d,
    recap,
    resultatComptable,
    resultatFiscal: beneficeFiscal > 0 ? beneficeFiscal : -deficitFiscal,
    deficitsImputes,
    deficitsFin,
    is,
    solde,
    controles,
  };
}

/** Lecture tolérante des paramètres mémorisés (jsonb) : valeurs inconnues ignorées, défauts sinon. */
export function lireParametres(valeurs: unknown): ParametresLiasse {
  const o = valeurs && typeof valeurs === "object" && !Array.isArray(valeurs) ? (valeurs as Record<string, unknown>) : {};
  const nombre = (v: unknown, defaut: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? arrondi2(v) : defaut);
  return {
    tauxReduit: typeof o.taux_reduit === "boolean" ? o.taux_reduit : PARAMETRES_DEFAUT.tauxReduit,
    deficitsAnterieurs: nombre(o.deficits_anterieurs, 0),
    creditsImpot: nombre(o.credits_impot, 0),
    acomptesVerses: o.acomptes_is_verses === null || o.acomptes_is_verses === undefined ? null : nombre(o.acomptes_is_verses, 0),
  };
}

export function ecrireParametres(p: ParametresLiasse): Record<string, number | boolean | null> {
  return {
    taux_reduit: p.tauxReduit,
    deficits_anterieurs: arrondi2(p.deficitsAnterieurs),
    credits_impot: arrondi2(p.creditsImpot),
    acomptes_is_verses: p.acomptesVerses === null ? null : arrondi2(p.acomptesVerses),
  };
}
