import assert from "node:assert/strict";
import { test } from "node:test";
import { compteDeResultat } from "../etats";
import { declarationsVersCsv, champCsv } from "./csv";
import { cumuler, ecrireParametres, lireParametres, preparerLiasse, PARAMETRES_DEFAUT, type EntreeLiasse } from "./liasse";
import type { Declaration, LigneDeclaration, Mouvement } from "./types";

const exercice = { debut: "2026-01-01", fin: "2026-12-31" };

/** Exercice : capital 1 000, ventes 100 000 HT encaissées 90 000 TTC, charges 30 000, ordinateur 3 000 amorti 1 000, amende 200, IS 9 000. */
const mouvements: Mouvement[] = [
  { compte_num: "101300", journal_code: "BQ", debit: 0, credit: 1000 },
  { compte_num: "512000", journal_code: "BQ", debit: 1000 + 90000, credit: 36000 + 3600 + 200 },
  { compte_num: "411000", journal_code: "VE", debit: 120000, credit: 0 },
  { compte_num: "411000", journal_code: "BQ", debit: 0, credit: 90000 },
  { compte_num: "706000", journal_code: "VE", debit: 0, credit: 100000 },
  { compte_num: "445710", journal_code: "VE", debit: 0, credit: 20000 },
  { compte_num: "626000", journal_code: "AC", debit: 30000, credit: 0 },
  { compte_num: "218300", journal_code: "AC", debit: 3000, credit: 0 },
  { compte_num: "445660", journal_code: "AC", debit: 6600, credit: 0 },
  { compte_num: "401000", journal_code: "AC", debit: 0, credit: 39600 },
  { compte_num: "401000", journal_code: "BQ", debit: 39600, credit: 0 },
  { compte_num: "671200", journal_code: "BQ", debit: 200, credit: 0 },
  { compte_num: "681100", journal_code: "OD", debit: 1000, credit: 0 },
  { compte_num: "281830", journal_code: "OD", debit: 0, credit: 1000 },
  { compte_num: "695000", journal_code: "OD", debit: 9000, credit: 0 },
  { compte_num: "444000", journal_code: "OD", debit: 0, credit: 9000 },
];

function entree(p: Partial<EntreeLiasse> = {}): EntreeLiasse {
  return { exercice, soldesAvant: [], mouvements, ajustements: [], parametres: PARAMETRES_DEFAUT, acomptesCalcules: 0, ...p };
}

function ligne(d: Declaration, cle: string): LigneDeclaration {
  const l = d.cadres.flatMap((c) => c.lignes).find((x) => x.cle === cle);
  assert.ok(l, `ligne ${cle} absente de ${d.formulaire}`);
  return l;
}

test("2033-B : compte de résultat cohérent avec les états financiers, réintégrations automatiques", () => {
  const l = preparerLiasse(entree());
  assert.equal(ligne(l.b, "production_services").montant, 100000);
  assert.equal(ligne(l.b, "autres_charges_externes").montant, 30000);
  assert.equal(ligne(l.b, "dotations_amortissements").montant, 1000);
  assert.equal(ligne(l.b, "charges_exceptionnelles").montant, 200);
  assert.equal(ligne(l.b, "impot_benefices").montant, 9000);
  assert.equal(l.resultatComptable, 100000 - 30000 - 1000 - 200 - 9000);
  assert.equal(l.resultatComptable, compteDeResultat(cumuler([], mouvements)).resultat);
  assert.equal(ligne(l.b, "resultat_comptable").case, "310");
  assert.equal(ligne(l.b, "reint_is").montant, 9000);
  assert.equal(ligne(l.b, "reint_amendes").montant, 200);
  assert.equal(ligne(l.b, "benefice_fiscal").montant, 69000);
  assert.equal(ligne(l.b, "benefice_fiscal").case, "370");
  assert.ok(l.controles.some((c) => c.niveau === "ok" && c.message.includes("identique")));
});

test("réintégrations et déductions saisies, quote-part non déductible", () => {
  const l = preparerLiasse(
    entree({
      ajustements: [
        { sens: "reintegration", nature: "quote_part", libelle: "Quote-part véhicule", montant: 800 },
        { sens: "reintegration", nature: "amendes", libelle: "Majoration URSSAF", montant: 100 },
        { sens: "deduction", nature: "autre_deduction", libelle: "Produit exonéré", montant: 400 },
        { sens: "deduction", nature: "amendes", libelle: "Incohérent", montant: 10 },
      ],
    }),
  );
  assert.equal(ligne(l.b, "reint_diverses").montant, 800);
  assert.equal(ligne(l.b, "reint_amendes").montant, 300);
  assert.equal(ligne(l.b, "reint_amendes").saisi, true);
  assert.equal(ligne(l.b, "ded_diverses").montant, 410);
  assert.ok(l.controles.some((c) => c.message.includes("incohérente")));
  assert.equal(l.resultatFiscal, 69000 + 800 + 100 - 410);
});

test("2033-A : bilan équilibré, amortissements déduits, IS en dettes", () => {
  const l = preparerLiasse(entree());
  assert.equal(ligne(l.a, "immo_corporelles").montant, 2000);
  assert.equal(ligne(l.a, "immo_corporelles").base, 3000);
  assert.equal(ligne(l.a, "creances_clients").montant, 30000);
  assert.equal(ligne(l.a, "autres_creances").montant, 6600);
  assert.equal(ligne(l.a, "disponibilites").montant, 51200);
  assert.equal(ligne(l.a, "capital").montant, 1000);
  assert.equal(ligne(l.a, "resultat").montant, l.resultatComptable);
  assert.equal(ligne(l.a, "autres_dettes").montant, 29000);
  assert.equal(ligne(l.a, "total_actif").montant, ligne(l.a, "total_passif").montant);
  assert.ok(l.controles.some((c) => c.message.startsWith("Bilan équilibré")));
});

test("2033-A : résultats antérieurs non affectés signalés, découvert en emprunts", () => {
  const avant = [
    { compte_num: "706000", debit: 0, credit: 500 },
    { compte_num: "512000", debit: 500, credit: 0 },
  ];
  const decouvert: Mouvement[] = [
    { compte_num: "512000", journal_code: "BQ", debit: 0, credit: 800 },
    { compte_num: "626000", journal_code: "BQ", debit: 800, credit: 0 },
  ];
  const l = preparerLiasse(entree({ soldesAvant: avant, mouvements: decouvert }));
  assert.equal(ligne(l.a, "report_a_nouveau").montant, 500);
  assert.equal(ligne(l.a, "emprunts").montant, 300);
  assert.equal(ligne(l.a, "resultat").montant, -800);
  assert.equal(ligne(l.a, "total_actif").montant, ligne(l.a, "total_passif").montant);
  assert.ok(l.controles.some((c) => c.niveau === "alerte" && c.message.includes("non encore affectés")));
});

test("2033-C : début, acquisitions, dotations ; reprise de balance (AN) au début", () => {
  const avant = [{ compte_num: "218300", debit: 1500, credit: 0 }, { compte_num: "281830", debit: 0, credit: 500 }, { compte_num: "512000", debit: 0, credit: 1000 }];
  const an: Mouvement[] = [...mouvements, { compte_num: "205000", journal_code: "AN", debit: 400, credit: 0 }, { compte_num: "101300", journal_code: "AN", debit: 0, credit: 400 }];
  const l = preparerLiasse(entree({ soldesAvant: avant, mouvements: an }));
  const corpo = ligne(l.c, "corporelles");
  assert.equal(corpo.base, 1500);
  assert.equal(corpo.montant, 4500);
  assert.equal(corpo.sources.find((s) => s.compte === "augmentations")?.montant, 3000);
  const incorp = ligne(l.c, "incorporelles");
  assert.equal(incorp.base, 400, "reprise de balance comptée au début, pas en acquisition");
  assert.equal(incorp.sources.find((s) => s.compte === "augmentations")?.montant, 0);
  assert.equal(ligne(l.c, "amort_corporelles").montant, 1500);
  assert.ok(l.controles.some((c) => c.message.includes("Dotations aux amortissements cohérentes")));
});

test("déficit : 2033-D, report et imputation plafonnée", () => {
  const perte: Mouvement[] = [
    { compte_num: "626000", journal_code: "AC", debit: 5000, credit: 0 },
    { compte_num: "512000", journal_code: "BQ", debit: 0, credit: 5000 },
  ];
  const l = preparerLiasse(entree({ mouvements: perte, parametres: { ...PARAMETRES_DEFAUT, deficitsAnterieurs: 1000 } }));
  assert.equal(ligne(l.b, "deficit_fiscal").montant, 5000);
  assert.equal(ligne(l.b, "benefice_fiscal").montant, 0);
  assert.equal(ligne(l.d, "deficit_exercice").montant, 5000);
  assert.equal(ligne(l.d, "deficits_fin").montant, 6000);
  assert.equal(l.is.total, 0);
  assert.equal(ligne(l.recap, "deficit").montant, 5000);

  const imput = preparerLiasse(entree({ parametres: { ...PARAMETRES_DEFAUT, deficitsAnterieurs: 10000 } }));
  assert.equal(imput.deficitsImputes, 10000);
  assert.equal(ligne(imput.b, "benefice_fiscal").montant, 59000);
  assert.equal(ligne(imput.d, "deficits_fin").montant, 0);

  const gros: Mouvement[] = [
    { compte_num: "706000", journal_code: "VE", debit: 0, credit: 3_000_000 },
    { compte_num: "512000", journal_code: "BQ", debit: 3_000_000, credit: 0 },
  ];
  const plafond = preparerLiasse(entree({ mouvements: gros, parametres: { ...PARAMETRES_DEFAUT, deficitsAnterieurs: 5_000_000 } }));
  assert.equal(plafond.deficitsImputes, 2_000_000, "1 M€ + 50 % de l'excédent de 2 M€");
  assert.equal(plafond.deficitsFin, 3_000_000);
});

test("2065 / 2572 : IS 15 % puis 25 %, crédits d'impôt, acomptes calculés ou saisis", () => {
  const l = preparerLiasse(entree({ acomptesCalcules: 5000 }));
  assert.equal(l.is.baseTauxReduit, 42500);
  assert.equal(l.is.baseTauxNormal, 26500);
  assert.equal(l.is.total, 6375 + 6625);
  assert.equal(ligne(l.recap, "acomptes_verses").montant, 5000);
  assert.equal(ligne(l.recap, "solde").montant, 13000 - 5000);
  assert.ok(l.controles.some((c) => c.niveau === "alerte" && c.message.includes("IS comptabilisé")));
  const saisi = preparerLiasse(entree({ acomptesCalcules: 5000, parametres: { tauxReduit: false, deficitsAnterieurs: 0, creditsImpot: 1000, acomptesVerses: 20000 } }));
  assert.equal(saisi.is.total, 17250);
  assert.equal(saisi.solde.excedent, 20000 + 1000 - 17250);
  assert.equal(saisi.solde.solde, 0);
  assert.equal(saisi.solde.date, "2027-05-15");
});

test("exercice décalé et court : plafond du taux réduit proratisé", () => {
  const l = preparerLiasse(entree({ exercice: { debut: "2026-07-01", fin: "2027-03-31" } }));
  assert.equal(l.is.plafondTauxReduit, 31875);
  assert.ok(l.controles.some((c) => c.message.includes("9 mois")));
  assert.equal(l.solde.date, "2027-07-15");
});

test("compte non classé et paramètres mémorisés", () => {
  const l = preparerLiasse(entree({ mouvements: [{ compte_num: "791000", journal_code: "OD", debit: 0, credit: 50 }, { compte_num: "512000", journal_code: "OD", debit: 50, credit: 0 }, { compte_num: "699000", journal_code: "OD", debit: 0, credit: 30 }, { compte_num: "444000", journal_code: "OD", debit: 30, credit: 0 }] }));
  assert.equal(ligne(l.b, "autres_produits").montant, 50);
  assert.equal(ligne(l.b, "ded_diverses").montant, 30, "produit d'impôt (carry-back) déduit");
  assert.deepEqual(lireParametres({ taux_reduit: false, deficits_anterieurs: 12.345, credits_impot: -5, acomptes_is_verses: null }), { tauxReduit: false, deficitsAnterieurs: 12.35, creditsImpot: 0, acomptesVerses: null });
  assert.deepEqual(lireParametres("x"), PARAMETRES_DEFAUT);
  const p = { tauxReduit: true, deficitsAnterieurs: 10, creditsImpot: 2, acomptesVerses: 3 };
  assert.deepEqual(lireParametres(ecrireParametres(p)), p);
});

test("export CSV : cases, sources, contrôles, échappement", () => {
  const l = preparerLiasse(entree());
  const csv = declarationsVersCsv([l.b]);
  assert.ok(csv.startsWith("\uFEFFFormulaire;"));
  assert.match(csv, /2033-B-SD;Réintégrations;B;330;"?Impôt sur les sociétés/);
  assert.match(csv, /;695;Impôt sur les sociétés comptabilisé \(non déductible\);9000,00;/);
  assert.match(csv, /Avertissement/);
  assert.equal(champCsv("=SOMME(A1)"), "'=SOMME(A1)");
  assert.equal(champCsv('a;"b"'), '"a;""b"""');
  assert.equal(champCsv(-12.5), "-12,50");
});
