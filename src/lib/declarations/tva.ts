/**
 * Déclarations de TVA CA3 (mensuelle / trimestrielle) et CA12 (annuelle, acomptes semestriels)
 * préparées à partir des données agrégées de la fonction SQL donnees_tva. Module pur.
 * Les montants sont calculés au centime ; le formulaire se remplit à l'euro (arrondiEuro).
 */
import { arrondi2 } from "../format";
import type { RegimeTva } from "../types";
import { correspondance, FORMULAIRES, type CleTva, type Repere } from "./correspondance";
import type { Cadre, Controle, Declaration, LigneDeclaration, Mouvement, PeriodeDecl, Source } from "./types";

export type RegimeClient = "france" | "ue_services" | "ue_biens" | "hors_ue";

/** Ligne renvoyée par donnees_tva (une par sens / régime / nature / taux / compte). */
export type DonneeTva = {
  sens: "collectee" | "deductible";
  regime: RegimeClient;
  nature: string;
  taux: number | null;
  compte: string;
  base_ht: number;
  tva: number;
  nb: number;
  pieces: string[];
};

export type FormulaireTva = "CA3" | "CA12";

export type DeclarationEnregistree = {
  id: string;
  formulaire: FormulaireTva;
  debut: string;
  fin: string;
  collectee: number;
  deductible: number;
  credit_anterieur: number;
  credit_impute: number;
  acomptes: number;
  tva_nette: number;
  credit_a_reporter: number;
  liquidee_le: string;
};

export type EntreeTva = {
  formulaire: FormulaireTva;
  regimeTva: RegimeTva;
  tvaSurDebits: boolean;
  periode: PeriodeDecl;
  donnees: DonneeTva[];
  /** Solde débiteur du 445670 avant le début de la période (crédit à reporter des déclarations précédentes). */
  creditAnterieur: number;
  /** CA12 : acomptes versés dans l'année. */
  acomptes?: number;
  /** Mouvements de la période par compte et journal (contrôles 4457 / 4456). */
  mouvements: Mouvement[];
  /** Données et mouvements cumulés depuis l'origine jusqu'à la fin de la période (contrôles cumulés). */
  cumul?: { donnees: DonneeTva[]; mouvements: Mouvement[] };
  /** Déclaration déjà liquidée pour cette période. */
  enregistree?: DeclarationEnregistree | null;
  millesime?: number;
};

export type LigneEcriture = { compteDebit: string; compteCredit: string; montant: number; libelle: string };

export type ResultatTva = {
  collectee: number;
  deductibleImmo: number;
  deductibleAbs: number;
  deductible: number;
  creditAnterieur: number;
  creditImpute: number;
  tvaBrute: number;
  totalDeductible: number;
  tvaNette: number;
  credit: number;
  creditAReporter: number;
  acomptes: number;
  soldeAPayer: number;
  excedent: number;
  /** Ventes hors taxe par régime (pour les seuils et les acomptes). */
  baseAcomptesSuivants: number;
};

export type DeclarationTva = Declaration & { resultat: ResultatTva; ecriture: LigneEcriture[] };

/** Montant à reporter sur le formulaire (euros entiers, arrondi au plus proche). */
export function arrondiEuro(n: number): number {
  const v = Math.round(Math.abs(n) + 1e-9) * Math.sign(n);
  return v === 0 ? 0 : v;
}

export function declarationTvaApplicable(regime: RegimeTva): { applicable: boolean; formulaire: FormulaireTva | null; message: string } {
  if (regime === "franchise") {
    return { applicable: false, formulaire: null, message: "Franchise en base de TVA (art. 293 B du CGI) : aucune déclaration de TVA à déposer. Surveillez les seuils de chiffre d'affaires." };
  }
  if (regime === "reel_simplifie") {
    return { applicable: true, formulaire: "CA12", message: "Régime simplifié : déclaration annuelle CA12, deux acomptes semestriels (juillet 55 %, décembre 40 %)." };
  }
  return { applicable: true, formulaire: "CA3", message: "Régime réel normal : déclaration CA3 mensuelle (trimestrielle possible si la TVA annuelle est inférieure à 4 000 €)." };
}

const CLE_TAUX: Record<string, CleTva> = { "20": "taux_20", "10": "taux_10", "5.5": "taux_5_5", "2.1": "taux_2_1" };

/** Ligne du cadre A (montant des opérations) pour une donnée collectée. */
export function classerOperation(d: Pick<DonneeTva, "regime" | "nature" | "taux">): CleTva {
  switch (d.regime) {
    case "ue_services":
      return "autres_non_imposables";
    case "ue_biens":
      return "livraisons_intracom";
    case "hors_ue":
      return d.nature === "services" ? "autres_non_imposables" : "export";
    default:
      if (Number(d.taux ?? 0) === 0) return "autres_non_imposables";
      return CLE_TAUX[String(Number(d.taux))] ? "ventes_france" : "autres_imposables";
  }
}

/** Écriture de liquidation (identique à la fonction SQL liquider_tva). */
export function ecritureLiquidation(collectee: number, deductible: number, creditAnterieur: number, libelle: string): LigneEcriture[] {
  const c = arrondi2(collectee);
  const d = arrondi2(deductible);
  const k = Math.max(0, arrondi2(creditAnterieur));
  const pos = Math.max(c, 0);
  const e1 = Math.min(d, pos);
  const e2 = arrondi2(d - e1);
  const e3 = Math.max(-c, 0);
  const e4 = Math.min(k, arrondi2(pos - e1));
  const lignes: LigneEcriture[] = [
    { compteDebit: "445710", compteCredit: "445660", montant: arrondi2(e1), libelle: `${libelle} : TVA déductible imputée` },
    { compteDebit: "445670", compteCredit: "445660", montant: e2, libelle: `${libelle} : excédent de TVA déductible (crédit)` },
    { compteDebit: "445670", compteCredit: "445710", montant: arrondi2(e3), libelle: `${libelle} : TVA collectée négative (avoirs)` },
    { compteDebit: "445710", compteCredit: "445670", montant: arrondi2(e4), libelle: `${libelle} : crédit antérieur imputé` },
  ];
  return lignes.filter((l) => l.montant > 0);
}

function sommeTva(donnees: DonneeTva[], filtre: (d: DonneeTva) => boolean): number {
  return arrondi2(donnees.filter(filtre).reduce((t, d) => t + Number(d.tva), 0));
}

function mouvement(m: Mouvement[], compte: (c: string) => boolean, journal: string, sens: 1 | -1): number {
  return arrondi2(m.filter((x) => compte(x.compte_num) && x.journal_code === journal).reduce((t, x) => t + sens * (Number(x.credit) - Number(x.debit)), 0));
}

/** Acomptes CA12 de l'année suivante : 55 % en juillet, 40 % en décembre, si la base est d'au moins 1 000 €. */
export function acomptesCA12(baseAnneePrecedente: number, annee: number): { date: string; libelle: string; montant: number }[] {
  if (baseAnneePrecedente < 1000) return [];
  return [
    { date: `${annee}-07-24`, libelle: "Acompte de juillet (55 %)", montant: arrondiEuro(baseAnneePrecedente * 0.55) },
    { date: `${annee}-12-24`, libelle: "Acompte de décembre (40 %)", montant: arrondiEuro(baseAnneePrecedente * 0.4) },
  ];
}

export function preparerTva(e: EntreeTva): DeclarationTva {
  const app = declarationTvaApplicable(e.regimeTva);
  if (!app.applicable) throw new Error(app.message);
  const corr = correspondance(e.millesime);
  const reperes: Record<CleTva, Repere> = corr[e.formulaire];
  const ligne = (cle: CleTva, montant: number, sources: Source[], base: number | null = null, options: Partial<LigneDeclaration> = {}): LigneDeclaration => ({
    cle,
    ligne: reperes[cle].ligne,
    case: reperes[cle].case,
    libelle: reperes[cle].libelle,
    base: base === null ? null : arrondi2(base),
    montant: arrondi2(montant),
    sources,
    ...options,
  });
  const controles: Controle[] = [];
  const collectees = e.donnees.filter((d) => d.sens === "collectee");
  const deductibles = e.donnees.filter((d) => d.sens === "deductible");

  // ---- Cadre A : montant des opérations (bases HT) ----
  const operations = new Map<CleTva, { base: number; sources: Source[] }>();
  for (const d of collectees) {
    const cle = classerOperation(d);
    const o = operations.get(cle) ?? { base: 0, sources: [] };
    o.base = arrondi2(o.base + Number(d.base_ht));
    o.sources.push({ compte: d.compte, libelle: `${libelleRegime(d.regime)}, ${d.nature}${d.taux !== null ? `, ${Number(d.taux)} %` : ""} (${d.nb} mouvement${d.nb > 1 ? "s" : ""})`, montant: arrondi2(Number(d.base_ht)), pieces: d.pieces });
    operations.set(cle, o);
    if (d.regime !== "france" && Math.abs(Number(d.tva)) >= 0.005) {
      controles.push({ niveau: "erreur", message: `Opération ${libelleRegime(d.regime)} avec de la TVA (${arrondi2(Number(d.tva))} €) : une opération non imposable doit être à 0 %.` });
    }
    if (d.regime === "hors_ue" && d.nature === "mixte") {
      controles.push({ niveau: "alerte", message: "Facture « mixte » à un client hors UE classée en exportation (E1) : répartissez biens (E1) et services (E2) si besoin." });
    }
    if (d.regime === "ue_biens" && d.nature === "services") {
      controles.push({ niveau: "alerte", message: "Client « livraison de biens UE » facturé en services : vérifiez le régime du client (prestations → autoliquidation, ligne E2)." });
    }
  }
  const ordreA: CleTva[] = ["ventes_france", "autres_imposables", "export", "autres_non_imposables", "livraisons_intracom"];
  const cadreA: LigneDeclaration[] = ordreA
    .filter((cle) => operations.has(cle))
    .map((cle) => {
      const o = operations.get(cle)!;
      return ligne(cle, o.base, o.sources);
    });

  // ---- Cadre B : TVA brute par taux ----
  const parTaux = new Map<string, { base: number; tva: number; nb: number; sources: Source[] }>();
  for (const d of collectees.filter((x) => x.regime === "france" && Number(x.taux ?? 0) > 0)) {
    const t = String(Number(d.taux));
    const o = parTaux.get(t) ?? { base: 0, tva: 0, nb: 0, sources: [] };
    o.base = arrondi2(o.base + Number(d.base_ht));
    o.tva = arrondi2(o.tva + Number(d.tva));
    o.nb += d.nb;
    o.sources.push({ compte: "445710", libelle: `TVA collectée ${t} % — ventes ${d.compte} (${d.nature})`, montant: arrondi2(Number(d.tva)), pieces: d.pieces });
    parTaux.set(t, o);
  }
  const lignesTaux: LigneDeclaration[] = [];
  for (const [t, o] of [...parTaux.entries()].sort((a, b) => Number(b[0]) - Number(a[0]))) {
    const cle = CLE_TAUX[t];
    if (!cle) {
      controles.push({ niveau: "erreur", message: `Taux de ${t} % sans ligne connue sur le formulaire : à déclarer manuellement.` });
      continue;
    }
    lignesTaux.push(ligne(cle, o.tva, o.sources, o.base));
    const theorique = (o.base * Number(t)) / 100;
    if (Math.abs(theorique - o.tva) > 0.01 * o.nb + 0.01) {
      controles.push({ niveau: "alerte", message: `Taux ${t} % : TVA ${o.tva.toFixed(2)} € pour une base de ${o.base.toFixed(2)} € (théorique ${theorique.toFixed(2)} €), écart supérieur aux arrondis par facture.` });
    }
  }
  const collectee = sommeTva(collectees, (d) => d.regime === "france");
  const tvaBrute = collectee;

  // ---- Déductions ----
  const estImmo = (c: string) => c.startsWith("2");
  const deductibleImmo = sommeTva(deductibles, (d) => estImmo(d.compte));
  const deductibleAbs = sommeTva(deductibles, (d) => !estImmo(d.compte));
  const deductible = arrondi2(deductibleImmo + deductibleAbs);
  const sourcesDed = (immo: boolean): Source[] =>
    deductibles
      .filter((d) => estImmo(d.compte) === immo)
      .map((d) => ({ compte: d.compte, libelle: `Dépenses payées sur la période, compte ${d.compte} (HT ${arrondi2(Number(d.base_ht)).toFixed(2)} €, ${d.nb} pièce${d.nb > 1 ? "s" : ""})`, montant: arrondi2(Number(d.tva)), pieces: d.pieces }));
  const creditAnterieur = Math.max(0, arrondi2(e.creditAnterieur));
  const totalDeductible = arrondi2(deductible + creditAnterieur);
  const net = arrondi2(tvaBrute - totalDeductible);
  const tvaNette = Math.max(0, net);
  const credit = Math.max(0, -net);
  const creditImpute = Math.min(creditAnterieur, Math.max(0, arrondi2(Math.max(collectee, 0) - Math.min(deductible, Math.max(collectee, 0)))));
  const acomptes = e.formulaire === "CA12" ? Math.max(0, arrondi2(e.acomptes ?? 0)) : 0;
  const soldeAPayer = e.formulaire === "CA12" ? Math.max(0, arrondi2(tvaNette - acomptes)) : tvaNette;
  const excedent = e.formulaire === "CA12" ? Math.max(0, arrondi2(acomptes - tvaNette)) : 0;

  const cadreB: LigneDeclaration[] = [
    ...lignesTaux,
    ligne("tva_brute", tvaBrute, [{ compte: "445710", libelle: "TVA collectée exigible sur la période", montant: tvaBrute }], null, { total: true }),
  ];
  const cadreDed: LigneDeclaration[] = [
    ligne("deductible_immo", deductibleImmo, sourcesDed(true)),
    ligne("deductible_abs", deductibleAbs, sourcesDed(false)),
    ligne("credit_anterieur", creditAnterieur, creditAnterieur > 0 ? [{ compte: "445670", libelle: "Crédit de TVA à reporter (solde débiteur avant la période)", montant: creditAnterieur }] : []),
    ligne("total_deductible", totalDeductible, [], null, { total: true }),
  ];
  const cadreSolde: LigneDeclaration[] = [
    ligne("credit", credit, []),
    ligne("remboursement", 0, [], null, { saisi: true }),
    ligne("credit_a_reporter", credit, credit > 0 ? [{ compte: "445670", libelle: "Crédit porté au débit du 445670 par la liquidation", montant: credit }] : []),
    ligne("tva_nette", tvaNette, [], null, { total: true }),
  ];
  if (e.formulaire === "CA12") {
    cadreSolde.push(
      ligne("acomptes", acomptes, acomptes > 0 ? [{ compte: "445710", libelle: "Acomptes de juillet et décembre (saisis ou estimés)", montant: acomptes }] : [], null, { saisi: true }),
      ligne("solde_a_payer", soldeAPayer, [], null, { total: true }),
      ligne("excedent", excedent, []),
    );
  } else {
    cadreSolde.push(ligne("total_a_payer", tvaNette, [{ compte: "445710", libelle: "Solde créditeur du 445710 après liquidation", montant: tvaNette }], null, { total: true }));
  }

  // ---- Contrôles de cohérence avec la comptabilité ----
  const factureePeriode = mouvement(e.mouvements, (c) => c.startsWith("4457"), "VE", 1);
  const comptabiliseeDed = mouvement(e.mouvements, (c) => c.startsWith("4456"), "AC", -1);
  const ecartC = arrondi2(collectee - factureePeriode);
  if (e.tvaSurDebits) {
    controles.push(
      Math.abs(ecartC) < 0.01
        ? { niveau: "ok", message: `TVA collectée = mouvements du compte 4457 (journal des ventes) : ${collectee.toFixed(2)} €.` }
        : { niveau: "erreur", message: `Option sur les débits : TVA collectée déclarée ${collectee.toFixed(2)} € ≠ comptes 4457 (journal des ventes) ${factureePeriode.toFixed(2)} € (écart ${ecartC.toFixed(2)} €).` },
    );
  } else {
    controles.push({
      niveau: Math.abs(ecartC) < 0.01 ? "ok" : "info",
      message:
        Math.abs(ecartC) < 0.01
          ? `TVA collectée = mouvements du compte 4457 : ${collectee.toFixed(2)} €.`
          : `TVA sur encaissements : TVA exigible ${collectee.toFixed(2)} €, TVA facturée sur la période (4457, journal des ventes) ${factureePeriode.toFixed(2)} € ; l'écart (${ecartC.toFixed(2)} €) correspond aux factures encaissées sur une autre période.`,
    });
  }
  const ecartD = arrondi2(deductible - comptabiliseeDed);
  controles.push({
    niveau: Math.abs(ecartD) < 0.01 ? "ok" : "info",
    message:
      Math.abs(ecartD) < 0.01
        ? `TVA déductible = mouvements des comptes 4456 : ${deductible.toFixed(2)} €.`
        : `TVA déductible retenue à la date de paiement ${deductible.toFixed(2)} €, comptes 4456 (journal des achats, date de la dépense) ${comptabiliseeDed.toFixed(2)} € ; écart ${ecartD.toFixed(2)} € (dépenses payées sur une autre période).`,
  });
  if (e.cumul) {
    const cumulExigible = sommeTva(e.cumul.donnees, (d) => d.sens === "collectee" && d.regime === "france");
    const cumulFacture = mouvement(e.cumul.mouvements, (c) => c.startsWith("4457"), "VE", 1);
    if (cumulExigible > cumulFacture + 0.01) {
      controles.push({ niveau: "erreur", message: `TVA exigible cumulée (${cumulExigible.toFixed(2)} €) supérieure à la TVA facturée cumulée au compte 4457 (${cumulFacture.toFixed(2)} €) : encaissement sans facture ou facture supprimée.` });
    }
    const cumulDeduit = sommeTva(e.cumul.donnees, (d) => d.sens === "deductible");
    const cumulCompta = mouvement(e.cumul.mouvements, (c) => c.startsWith("4456"), "AC", -1);
    if (cumulDeduit > cumulCompta + 0.01) {
      controles.push({ niveau: "erreur", message: `TVA déductible cumulée (${cumulDeduit.toFixed(2)} €) supérieure aux comptes 4456 cumulés (${cumulCompta.toFixed(2)} €).` });
    }
  }
  if (!e.tvaSurDebits && collectees.some((d) => d.regime === "france" && d.nature !== "services" && Number(d.tva) !== 0)) {
    controles.push({ niveau: "alerte", message: "Ventes de biens déclarées à l'encaissement : la TVA sur les livraisons de biens est exigible à la livraison. Vérifiez la période de ces factures." });
  }
  if (collectee < 0) controles.push({ niveau: "info", message: "TVA collectée négative sur la période (avoirs supérieurs aux ventes) : elle s'ajoute au crédit." });
  if (e.formulaire === "CA3" && e.regimeTva === "reel_simplifie") {
    controles.push({ niveau: "alerte", message: "Votre régime est le réel simplifié : la déclaration à déposer est la CA12 annuelle." });
  }
  if (e.formulaire === "CA12" && e.regimeTva === "reel_normal") {
    controles.push({ niveau: "alerte", message: "Votre régime est le réel normal : déclarations CA3 mensuelles (ou trimestrielles)." });
  }
  if (e.formulaire === "CA12" && tvaNette + acomptes > 15000) {
    controles.push({ niveau: "alerte", message: "TVA exigible annuelle supérieure à 15 000 € : le régime réel normal (CA3 mensuelle) devient obligatoire l'année suivante." });
  }
  if (e.enregistree) {
    const dif = Math.abs(arrondi2(e.enregistree.collectee) - collectee) >= 0.01 || Math.abs(arrondi2(e.enregistree.deductible) - deductible) >= 0.01;
    controles.push(
      dif
        ? { niveau: "erreur", message: `La déclaration liquidée (collectée ${Number(e.enregistree.collectee).toFixed(2)} €, déductible ${Number(e.enregistree.deductible).toFixed(2)} €) ne correspond plus aux écritures : annulez-la et liquidez de nouveau.` }
        : { niveau: "ok", message: "Déclaration liquidée : la période est verrouillée et l'écriture de liquidation est passée." },
    );
  }

  const ecriture = ecritureLiquidation(collectee, deductible, creditAnterieur, `Liquidation TVA ${e.formulaire}`);
  const resultat: ResultatTva = {
    collectee,
    deductibleImmo,
    deductibleAbs,
    deductible,
    creditAnterieur,
    creditImpute,
    tvaBrute,
    totalDeductible,
    tvaNette,
    credit,
    creditAReporter: credit,
    acomptes,
    soldeAPayer,
    excedent,
    baseAcomptesSuivants: Math.max(0, arrondi2(collectee - deductibleAbs)),
  };
  const cadres: Cadre[] = [
    { titre: "A — Montant des opérations réalisées (hors taxe)", lignes: cadreA },
    { titre: "B — Décompte de la TVA à payer : TVA brute", lignes: cadreB },
    { titre: "TVA déductible", lignes: cadreDed },
    { titre: e.formulaire === "CA12" ? "Résultat de l'année, acomptes et solde" : "Crédit ou TVA à payer", lignes: cadreSolde },
  ];
  return {
    formulaire: e.formulaire,
    cerfa: FORMULAIRES[e.formulaire].cerfa,
    titre: FORMULAIRES[e.formulaire].titre,
    millesime: corr.millesime,
    correspondanceExacte: corr.exacte,
    periode: e.periode,
    cadres,
    controles,
    resultat,
    ecriture,
  };
}

export function libelleRegime(r: RegimeClient): string {
  switch (r) {
    case "ue_services":
      return "UE, prestations (autoliquidation)";
    case "ue_biens":
      return "UE, livraison de biens";
    case "hors_ue":
      return "Hors UE";
    default:
      return "France";
  }
}

/** Périodes de déclaration proposées : mois ou trimestres (CA3), année civile ou exercice (CA12). */
export function periodesTva(formulaire: FormulaireTva, annee: number, rythme: "mois" | "trimestre" = "mois", exercice?: { debut: string; fin: string }): PeriodeDecl[] {
  const fin = (a: number, m: number) => new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
  const mm = (m: number) => String(m).padStart(2, "0");
  if (formulaire === "CA12") {
    if (exercice && !(exercice.debut.endsWith("-01-01") && exercice.fin.endsWith("-12-31"))) {
      return [{ debut: exercice.debut, fin: exercice.fin, libelle: `Exercice du ${exercice.debut} au ${exercice.fin} (CA12E)` }];
    }
    return [{ debut: `${annee}-01-01`, fin: `${annee}-12-31`, libelle: `Année ${annee}` }];
  }
  if (rythme === "trimestre") {
    return [1, 2, 3, 4].map((t) => ({ debut: `${annee}-${mm(t * 3 - 2)}-01`, fin: fin(annee, t * 3), libelle: `T${t} ${annee}` }));
  }
  return Array.from({ length: 12 }, (_, i) => ({ debut: `${annee}-${mm(i + 1)}-01`, fin: fin(annee, i + 1), libelle: `${mm(i + 1)}/${annee}` }));
}
