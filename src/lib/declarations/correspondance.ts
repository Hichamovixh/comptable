/**
 * Correspondance « montant calculé → ligne / case du formulaire officiel », versionnée par millésime.
 * SEUL fichier où figurent les numéros de lignes et de cases (CA3 3310-CA3-SD, CA12 3517-S-SD,
 * 2033-A/B/C/D-SD, 2065-SD, 2571-SD, 2572-SD). Établie sans accès aux formulaires officiels :
 * chaque numéro est À VÉRIFIER sur le millésime en cours (impots.gouv.fr › Recherche de formulaires)
 * avant de recopier les montants. Pour un nouveau millésime : copier le bloc, corriger, ajouter la clé.
 */

export type Repere = {
  /** Numéro de ligne tel qu'imprimé sur le formulaire (ex. « 08 », « 9B », « 310 »). */
  ligne: string;
  /** Code de la case à remplir dans l'espace professionnel (ex. « 0979 »), s'il est connu. */
  case: string | null;
  libelle: string;
};

export type Formulaire = "CA3" | "CA12" | "2033-A" | "2033-B" | "2033-C" | "2033-D" | "2065" | "2571" | "2572";

export const FORMULAIRES: Record<Formulaire, { cerfa: string; titre: string }> = {
  CA3: { cerfa: "3310-CA3-SD", titre: "Déclaration de TVA mensuelle ou trimestrielle (régime réel normal)" },
  CA12: { cerfa: "3517-S-SD", titre: "Déclaration annuelle de TVA (régime simplifié)" },
  "2033-A": { cerfa: "2033-A-SD", titre: "Bilan simplifié" },
  "2033-B": { cerfa: "2033-B-SD", titre: "Compte de résultat simplifié et résultat fiscal" },
  "2033-C": { cerfa: "2033-C-SD", titre: "Immobilisations, amortissements, plus et moins-values" },
  "2033-D": { cerfa: "2033-D-SD", titre: "Relevé des provisions, déficits reportables" },
  "2065": { cerfa: "2065-SD", titre: "Déclaration de résultats — impôt sur les sociétés" },
  "2571": { cerfa: "2571-SD", titre: "Relevé d'acompte d'impôt sur les sociétés" },
  "2572": { cerfa: "2572-SD", titre: "Relevé de solde d'impôt sur les sociétés" },
};

/** Clés sémantiques communes CA3 / CA12 (cadres A et B). */
export type CleTva =
  | "ventes_france"
  | "autres_imposables"
  | "export"
  | "autres_non_imposables"
  | "livraisons_intracom"
  | "taux_20"
  | "taux_10"
  | "taux_5_5"
  | "taux_2_1"
  | "tva_brute"
  | "deductible_immo"
  | "deductible_abs"
  | "credit_anterieur"
  | "total_deductible"
  | "credit"
  | "remboursement"
  | "credit_a_reporter"
  | "tva_nette"
  | "acomptes"
  | "solde_a_payer"
  | "excedent"
  | "total_a_payer";

export type CleBilan =
  | "immo_incorporelles"
  | "fonds_commercial"
  | "immo_corporelles"
  | "immo_financieres"
  | "total_actif_immobilise"
  | "stocks_marchandises"
  | "stocks_matieres"
  | "avances_versees"
  | "creances_clients"
  | "autres_creances"
  | "vmp"
  | "disponibilites"
  | "charges_constatees_avance"
  | "total_actif_circulant"
  | "total_actif"
  | "capital"
  | "ecarts_reevaluation"
  | "reserve_legale"
  | "reserves_reglementees"
  | "autres_reserves"
  | "report_a_nouveau"
  | "resultat"
  | "provisions_reglementees"
  | "total_capitaux_propres"
  | "provisions_risques"
  | "emprunts"
  | "avances_recues"
  | "fournisseurs"
  | "autres_dettes"
  | "produits_constates_avance"
  | "total_dettes"
  | "total_passif";

export type CleResultat =
  | "ventes_marchandises"
  | "production_biens"
  | "production_services"
  | "production_stockee"
  | "production_immobilisee"
  | "subventions"
  | "autres_produits"
  | "total_produits"
  | "achats_marchandises"
  | "variation_stock_marchandises"
  | "achats_matieres"
  | "variation_stock_matieres"
  | "autres_charges_externes"
  | "impots_taxes"
  | "remunerations"
  | "charges_sociales"
  | "dotations_amortissements"
  | "dotations_provisions"
  | "autres_charges"
  | "total_charges"
  | "resultat_exploitation"
  | "produits_financiers"
  | "produits_exceptionnels"
  | "charges_financieres"
  | "charges_exceptionnelles"
  | "impot_benefices"
  | "resultat_comptable"
  | "reint_remunerations"
  | "reint_amortissements"
  | "reint_provisions"
  | "reint_amendes"
  | "reint_is"
  | "reint_diverses"
  | "total_reintegrations"
  | "ded_exonerations"
  | "ded_diverses"
  | "total_deductions"
  | "resultat_avant_deficits"
  | "deficits_imputes"
  | "benefice_fiscal"
  | "deficit_fiscal";

export type CleImmobilisations =
  | "incorporelles"
  | "corporelles"
  | "financieres"
  | "total_brut"
  | "amort_incorporelles"
  | "amort_corporelles"
  | "total_amortissements";

export type CleDeficits =
  | "deficits_debut"
  | "deficits_imputes"
  | "deficit_exercice"
  | "deficits_fin"
  | "provisions_debut"
  | "provisions_dotations"
  | "provisions_reprises"
  | "provisions_fin";

export type CleRecap =
  | "benefice"
  | "deficit"
  | "base_taux_reduit"
  | "base_taux_normal"
  | "is_taux_reduit"
  | "is_taux_normal"
  | "is_total"
  | "credits_impot"
  | "acomptes_verses"
  | "solde"
  | "excedent";

export type Correspondance = {
  millesime: number;
  CA3: Record<CleTva, Repere>;
  CA12: Record<CleTva, Repere>;
  "2033-A": Record<CleBilan, Repere>;
  "2033-B": Record<CleResultat, Repere>;
  "2033-C": Record<CleImmobilisations, Repere>;
  "2033-D": Record<CleDeficits, Repere>;
  "2065": Record<CleRecap, Repere>;
};

const r = (ligne: string, code: string | null, libelle: string): Repere => ({ ligne, case: code, libelle });

const M2026: Correspondance = {
  millesime: 2026,
  CA3: {
    ventes_france: r("A1", "0979", "Ventes, prestations de services"),
    autres_imposables: r("A2", "0981", "Autres opérations imposables"),
    export: r("E1", "0032", "Exportations hors UE"),
    autres_non_imposables: r("E2", "0033", "Autres opérations non imposables (dont prestations de services intracommunautaires B2B, art. 259-1 CGI)"),
    livraisons_intracom: r("F2", "0034", "Livraisons intracommunautaires à destination d'une personne assujettie"),
    taux_20: r("08", "0207", "Taux normal 20 %"),
    taux_10: r("9B", "0151", "Taux réduit 10 %"),
    taux_5_5: r("09", "0105", "Taux réduit 5,5 %"),
    taux_2_1: r("T2", "0153", "Taux particulier 2,1 % (France métropolitaine)"),
    tva_brute: r("16", null, "Total de la TVA brute due"),
    deductible_immo: r("19", "0703", "TVA déductible sur biens constituant des immobilisations"),
    deductible_abs: r("20", "0702", "TVA déductible sur autres biens et services"),
    credit_anterieur: r("22", "8001", "Report du crédit apparaissant ligne 27 de la précédente déclaration"),
    total_deductible: r("23", null, "Total TVA déductible"),
    credit: r("25", "0705", "Crédit de TVA (ligne 23 − ligne 16)"),
    remboursement: r("26", "8002", "Remboursement de crédit demandé"),
    credit_a_reporter: r("27", "8003", "Crédit de TVA à reporter (ligne 25 − ligne 26)"),
    tva_nette: r("28", "8901", "TVA nette due (ligne 16 − ligne 23)"),
    acomptes: r("—", null, "Sans objet (CA3)"),
    solde_a_payer: r("—", null, "Sans objet (CA3)"),
    excedent: r("—", null, "Sans objet (CA3)"),
    total_a_payer: r("32", "9992", "Total à payer"),
  },
  CA12: {
    ventes_france: r("01", "0979", "Ventes, prestations de services"),
    autres_imposables: r("02", "0981", "Autres opérations imposables"),
    export: r("04", "0032", "Exportations hors UE"),
    autres_non_imposables: r("05", "0033", "Autres opérations non imposables (dont prestations intracommunautaires B2B)"),
    livraisons_intracom: r("06", "0034", "Livraisons intracommunautaires"),
    taux_20: r("08", "0207", "Taux normal 20 %"),
    taux_10: r("9B", "0151", "Taux réduit 10 %"),
    taux_5_5: r("09", "0105", "Taux réduit 5,5 %"),
    taux_2_1: r("11", "0153", "Taux particulier 2,1 %"),
    tva_brute: r("16", null, "Total de la TVA due"),
    deductible_immo: r("23", "0703", "TVA déductible sur immobilisations"),
    deductible_abs: r("24", "0702", "TVA déductible sur autres biens et services"),
    credit_anterieur: r("25", "8001", "Report du crédit de la déclaration précédente"),
    total_deductible: r("27", null, "Total TVA déductible"),
    credit: r("29", "0705", "Crédit de TVA (TVA déductible > TVA due)"),
    remboursement: r("30", "8002", "Remboursement demandé"),
    credit_a_reporter: r("31", "8003", "Crédit à reporter"),
    tva_nette: r("28", "8901", "TVA nette due"),
    acomptes: r("32", "0018", "Acomptes versés au cours de l'année (juillet et décembre)"),
    solde_a_payer: r("33", "9992", "Solde à payer"),
    excedent: r("34", "0020", "Excédent de versement (acomptes > TVA nette due)"),
    total_a_payer: r("57", "9992", "Total à payer"),
  },
  "2033-A": {
    immo_incorporelles: r("Actif", "014", "Immobilisations incorporelles (autres)"),
    fonds_commercial: r("Actif", "010", "Fonds commercial"),
    immo_corporelles: r("Actif", "028", "Immobilisations corporelles"),
    immo_financieres: r("Actif", "040", "Immobilisations financières"),
    total_actif_immobilise: r("Actif", "044", "Total I (actif immobilisé)"),
    stocks_matieres: r("Actif", "050", "Stocks de matières premières, approvisionnements, en cours"),
    stocks_marchandises: r("Actif", "060", "Stocks de marchandises"),
    avances_versees: r("Actif", "064", "Avances et acomptes versés sur commandes"),
    creances_clients: r("Actif", "068", "Créances clients et comptes rattachés"),
    autres_creances: r("Actif", "072", "Autres créances (dont TVA, État)"),
    vmp: r("Actif", "080", "Valeurs mobilières de placement"),
    disponibilites: r("Actif", "084", "Disponibilités"),
    charges_constatees_avance: r("Actif", "092", "Charges constatées d'avance"),
    total_actif_circulant: r("Actif", "096", "Total II (actif circulant)"),
    total_actif: r("Actif", "110", "Total général (I + II)"),
    capital: r("Passif", "120", "Capital social ou individuel"),
    ecarts_reevaluation: r("Passif", "124", "Écarts de réévaluation"),
    reserve_legale: r("Passif", "126", "Réserve légale"),
    reserves_reglementees: r("Passif", "130", "Réserves réglementées"),
    autres_reserves: r("Passif", "132", "Autres réserves"),
    report_a_nouveau: r("Passif", "134", "Report à nouveau"),
    resultat: r("Passif", "136", "Résultat de l'exercice (bénéfice ou perte)"),
    provisions_reglementees: r("Passif", "140", "Provisions réglementées"),
    total_capitaux_propres: r("Passif", "142", "Total I (capitaux propres)"),
    provisions_risques: r("Passif", "154", "Provisions pour risques et charges (total II)"),
    emprunts: r("Passif", "156", "Emprunts et dettes assimilées (dont concours bancaires)"),
    avances_recues: r("Passif", "164", "Avances et acomptes reçus sur commandes en cours"),
    fournisseurs: r("Passif", "166", "Fournisseurs et comptes rattachés"),
    autres_dettes: r("Passif", "172", "Autres dettes (fiscales, sociales, associés…)"),
    produits_constates_avance: r("Passif", "174", "Produits constatés d'avance"),
    total_dettes: r("Passif", "176", "Total III (dettes)"),
    total_passif: r("Passif", "180", "Total général (I + II + III)"),
  },
  "2033-B": {
    ventes_marchandises: r("A", "210", "Ventes de marchandises"),
    production_biens: r("A", "214", "Production vendue — biens"),
    production_services: r("A", "218", "Production vendue — services"),
    production_stockee: r("A", "222", "Production stockée"),
    production_immobilisee: r("A", "224", "Production immobilisée"),
    subventions: r("A", "226", "Subventions d'exploitation"),
    autres_produits: r("A", "230", "Autres produits"),
    total_produits: r("A", "232", "Total des produits d'exploitation"),
    achats_marchandises: r("A", "234", "Achats de marchandises"),
    variation_stock_marchandises: r("A", "236", "Variation de stock (marchandises)"),
    achats_matieres: r("A", "238", "Achats de matières premières et autres approvisionnements"),
    variation_stock_matieres: r("A", "240", "Variation de stock (matières premières et approvisionnements)"),
    autres_charges_externes: r("A", "242", "Autres charges externes"),
    impots_taxes: r("A", "244", "Impôts, taxes et versements assimilés"),
    remunerations: r("A", "250", "Rémunérations du personnel"),
    charges_sociales: r("A", "252", "Charges sociales"),
    dotations_amortissements: r("A", "254", "Dotations aux amortissements"),
    dotations_provisions: r("A", "256", "Dotations aux provisions"),
    autres_charges: r("A", "262", "Autres charges"),
    total_charges: r("A", "264", "Total des charges d'exploitation"),
    resultat_exploitation: r("A", "270", "Résultat d'exploitation"),
    produits_financiers: r("A", "280", "Produits financiers"),
    produits_exceptionnels: r("A", "290", "Produits exceptionnels"),
    charges_financieres: r("A", "294", "Charges financières"),
    charges_exceptionnelles: r("A", "300", "Charges exceptionnelles"),
    impot_benefices: r("A", "306", "Impôts sur les bénéfices"),
    resultat_comptable: r("B", "310", "Bénéfice ou perte (résultat comptable)"),
    reint_remunerations: r("B", "316", "Rémunérations et avantages personnels non déductibles"),
    reint_amortissements: r("B", "318", "Amortissements excédentaires (art. 39-4 CGI) et autres amortissements non déductibles"),
    reint_provisions: r("B", "322", "Provisions et charges à payer non déductibles"),
    reint_amendes: r("B", "324", "Amendes et pénalités"),
    reint_is: r("B", "330", "Impôt sur les sociétés (réintégration)"),
    reint_diverses: r("B", "330", "Réintégrations diverses (dont quote-part non déductible)"),
    total_reintegrations: r("B", "—", "Total des réintégrations"),
    ded_exonerations: r("B", "342", "Exonérations et abattements"),
    ded_diverses: r("B", "350", "Déductions diverses"),
    total_deductions: r("B", "—", "Total des déductions"),
    resultat_avant_deficits: r("B", "—", "Résultat fiscal avant imputation des déficits"),
    deficits_imputes: r("B", "360", "Déficits antérieurs imputés sur le résultat de l'exercice"),
    benefice_fiscal: r("B", "370", "Résultat fiscal — bénéfice"),
    deficit_fiscal: r("B", "372", "Résultat fiscal — déficit"),
  },
  "2033-C": {
    incorporelles: r("I", "400", "Immobilisations incorporelles (valeur brute)"),
    corporelles: r("I", "420", "Immobilisations corporelles (valeur brute)"),
    financieres: r("I", "480", "Immobilisations financières (valeur brute)"),
    total_brut: r("I", "490", "Total des immobilisations (valeur brute)"),
    amort_incorporelles: r("II", "500", "Amortissements — immobilisations incorporelles"),
    amort_corporelles: r("II", "520", "Amortissements — immobilisations corporelles"),
    total_amortissements: r("II", "570", "Total des amortissements"),
  },
  "2033-D": {
    provisions_debut: r("I", "—", "Provisions et dépréciations au début de l'exercice"),
    provisions_dotations: r("I", "—", "Augmentations (dotations de l'exercice)"),
    provisions_reprises: r("I", "—", "Diminutions (reprises de l'exercice)"),
    provisions_fin: r("I", "—", "Provisions et dépréciations à la fin de l'exercice"),
    deficits_debut: r("II", "982", "Déficits restant à reporter au titre de l'exercice précédent"),
    deficits_imputes: r("II", "983", "Déficits imputés"),
    deficit_exercice: r("II", "860", "Déficit de l'exercice"),
    deficits_fin: r("II", "870", "Total des déficits restant à reporter"),
  },
  "2065": {
    benefice: r("Cadre B", "—", "Résultat fiscal : bénéfice (report de la 2033-B, ligne 370)"),
    deficit: r("Cadre B", "—", "Résultat fiscal : déficit (report de la 2033-B, ligne 372)"),
    base_taux_reduit: r("Cadre B", "—", "Bénéfice imposable au taux réduit de 15 %"),
    base_taux_normal: r("Cadre B", "—", "Bénéfice imposable au taux normal de 25 %"),
    is_taux_reduit: r("2572", "—", "IS au taux de 15 %"),
    is_taux_normal: r("2572", "—", "IS au taux de 25 %"),
    is_total: r("2572", "—", "Montant total de l'impôt sur les sociétés"),
    credits_impot: r("2572", "—", "Crédits et réductions d'impôt imputables"),
    acomptes_verses: r("2572", "—", "Acomptes versés (relevés 2571)"),
    solde: r("2572", "—", "Solde à payer"),
    excedent: r("2572", "—", "Excédent de versement (restituable)"),
  },
};

const PAR_MILLESIME: Record<number, Correspondance> = { 2026: M2026 };

/** Millésime le plus récent disponible. */
export const MILLESIME_COURANT = 2026;

export const AVERTISSEMENT_CASES =
  "Numéros de lignes et de cases indicatifs (millésime 2026, établis sans accès aux formulaires officiels) : vérifiez-les sur le formulaire du millésime en cours avant de recopier les montants.";

/** Correspondance du millésime demandé, sinon la plus récente antérieure (indiquée comme telle). */
export function correspondance(millesime: number = MILLESIME_COURANT): Correspondance & { exacte: boolean } {
  const exact = PAR_MILLESIME[millesime];
  if (exact) return { ...exact, exacte: true };
  const connus = Object.keys(PAR_MILLESIME).map(Number).sort((a, b) => a - b);
  const anterieur = connus.filter((a) => a <= millesime).pop() ?? connus[0];
  return { ...PAR_MILLESIME[anterieur], exacte: false };
}
