import assert from "node:assert/strict";
import { test } from "node:test";
import { correspondance, MILLESIME_COURANT } from "./correspondance";
import {
  acomptesCA12,
  arrondiEuro,
  classerOperation,
  declarationTvaApplicable,
  ecritureLiquidation,
  periodesTva,
  preparerTva,
  type DonneeTva,
  type EntreeTva,
} from "./tva";
import type { LigneDeclaration } from "./types";

const mars = { debut: "2026-03-01", fin: "2026-03-31", libelle: "03/2026" };

function donnee(p: Partial<DonneeTva>): DonneeTva {
  return { sens: "collectee", regime: "france", nature: "services", taux: 20, compte: "706000", base_ht: 0, tva: 0, nb: 1, pieces: ["FA-2026-0001"], ...p };
}

function entree(p: Partial<EntreeTva> = {}): EntreeTva {
  return { formulaire: "CA3", regimeTva: "reel_normal", tvaSurDebits: false, periode: mars, donnees: [], creditAnterieur: 0, mouvements: [], ...p };
}

function ligne(d: ReturnType<typeof preparerTva>, cle: string): LigneDeclaration {
  const l = d.cadres.flatMap((c) => c.lignes).find((x) => x.cle === cle);
  assert.ok(l, `ligne ${cle} absente`);
  return l;
}

test("franchise en base : aucune déclaration", () => {
  assert.equal(declarationTvaApplicable("franchise").applicable, false);
  assert.throws(() => preparerTva(entree({ regimeTva: "franchise" })), /Franchise en base/);
  assert.equal(declarationTvaApplicable("reel_simplifie").formulaire, "CA12");
  assert.equal(declarationTvaApplicable("reel_normal").formulaire, "CA3");
});

test("classement des opérations par régime client et nature", () => {
  assert.equal(classerOperation({ regime: "france", nature: "services", taux: 20 }), "ventes_france");
  assert.equal(classerOperation({ regime: "france", nature: "services", taux: 0 }), "autres_non_imposables");
  assert.equal(classerOperation({ regime: "ue_services", nature: "services", taux: 0 }), "autres_non_imposables");
  assert.equal(classerOperation({ regime: "ue_biens", nature: "biens", taux: 0 }), "livraisons_intracom");
  assert.equal(classerOperation({ regime: "hors_ue", nature: "biens", taux: 0 }), "export");
  assert.equal(classerOperation({ regime: "hors_ue", nature: "services", taux: 0 }), "autres_non_imposables");
  assert.equal(classerOperation({ regime: "hors_ue", nature: "mixte", taux: 0 }), "export");
});

test("réel normal : CA3 par taux, déductible immobilisations / services, TVA nette", () => {
  const d = preparerTva(
    entree({
      donnees: [
        donnee({ taux: 20, base_ht: 1000, tva: 200, nb: 2 }),
        donnee({ taux: 10, base_ht: 100, tva: 10 }),
        donnee({ taux: 5.5, base_ht: 200, tva: 11 }),
        donnee({ sens: "deductible", taux: null, compte: "626000", base_ht: 100, tva: 20, nature: "achats" }),
        donnee({ sens: "deductible", taux: null, compte: "218300", base_ht: 500, tva: 100, nature: "achats" }),
      ],
      mouvements: [
        { compte_num: "445710", journal_code: "VE", debit: 0, credit: 221 },
        { compte_num: "445660", journal_code: "AC", debit: 120, credit: 0 },
      ],
    }),
  );
  assert.equal(d.cerfa, "3310-CA3-SD");
  assert.equal(ligne(d, "ventes_france").montant, 1300);
  assert.equal(ligne(d, "taux_20").montant, 200);
  assert.equal(ligne(d, "taux_20").base, 1000);
  assert.equal(ligne(d, "taux_20").ligne, "08");
  assert.equal(ligne(d, "taux_10").montant, 10);
  assert.equal(ligne(d, "taux_5_5").montant, 11);
  assert.equal(ligne(d, "tva_brute").montant, 221);
  assert.equal(ligne(d, "deductible_immo").montant, 100);
  assert.equal(ligne(d, "deductible_abs").montant, 20);
  assert.equal(ligne(d, "tva_nette").montant, 101);
  assert.equal(ligne(d, "total_a_payer").montant, 101);
  assert.equal(d.resultat.credit, 0);
  assert.ok(d.controles.every((c) => c.niveau === "ok"), JSON.stringify(d.controles));
  // sources : chaque montant renvoie à ses comptes et pièces
  assert.deepEqual(ligne(d, "deductible_immo").sources[0].compte, "218300");
  assert.deepEqual(ligne(d, "taux_20").sources[0].pieces, ["FA-2026-0001"]);
  assert.deepEqual(
    d.ecriture.map((e) => [e.compteDebit, e.compteCredit, e.montant]),
    [["445710", "445660", 120]],
  );
});

test("crédit de TVA : report, imputation sur la période suivante", () => {
  const d1 = preparerTva(entree({ donnees: [donnee({ base_ht: 100, tva: 20 }), donnee({ sens: "deductible", taux: null, compte: "218300", base_ht: 1000, tva: 200 })] }));
  assert.equal(d1.resultat.credit, 180);
  assert.equal(ligne(d1, "credit").montant, 180);
  assert.equal(ligne(d1, "credit_a_reporter").montant, 180);
  assert.equal(ligne(d1, "tva_nette").montant, 0);
  assert.deepEqual(d1.ecriture.map((e) => [e.compteDebit, e.compteCredit, e.montant]), [["445710", "445660", 20], ["445670", "445660", 180]]);

  const d2 = preparerTva(entree({ periode: { debut: "2026-04-01", fin: "2026-04-30", libelle: "04" }, creditAnterieur: 180, donnees: [donnee({ base_ht: 500, tva: 100 })] }));
  assert.equal(ligne(d2, "credit_anterieur").montant, 180);
  assert.equal(ligne(d2, "credit_anterieur").ligne, "22");
  assert.equal(ligne(d2, "total_deductible").montant, 180);
  assert.equal(d2.resultat.creditImpute, 100);
  assert.equal(d2.resultat.credit, 80);
  assert.deepEqual(d2.ecriture.map((e) => [e.compteDebit, e.compteCredit, e.montant]), [["445710", "445670", 100]]);
});

test("avoirs supérieurs aux ventes : TVA collectée négative ajoutée au crédit", () => {
  const d = preparerTva(entree({ donnees: [donnee({ base_ht: -100, tva: -20 })] }));
  assert.equal(d.resultat.credit, 20);
  assert.ok(d.controles.some((c) => c.message.includes("négative")));
  assert.deepEqual(d.ecriture.map((e) => [e.compteDebit, e.compteCredit, e.montant]), [["445670", "445710", 20]]);
});

test("intracommunautaire et export : bases non imposables, TVA à 0, erreur si TVA", () => {
  const d = preparerTva(
    entree({
      donnees: [
        donnee({ regime: "ue_services", taux: 0, base_ht: 700 }),
        donnee({ regime: "ue_biens", nature: "biens", taux: 0, compte: "707000", base_ht: 300 }),
        donnee({ regime: "hors_ue", nature: "biens", taux: 0, compte: "707000", base_ht: 5000 }),
        donnee({ regime: "hors_ue", nature: "services", taux: 0, base_ht: 50 }),
      ],
    }),
  );
  assert.equal(ligne(d, "autres_non_imposables").montant, 750);
  assert.equal(ligne(d, "autres_non_imposables").ligne, "E2");
  assert.equal(ligne(d, "livraisons_intracom").montant, 300);
  assert.equal(ligne(d, "livraisons_intracom").ligne, "F2");
  assert.equal(ligne(d, "export").montant, 5000);
  assert.equal(ligne(d, "tva_brute").montant, 0);
  assert.equal(d.ecriture.length, 0);
  const erreur = preparerTva(entree({ donnees: [donnee({ regime: "ue_services", taux: 20, base_ht: 100, tva: 20 })] }));
  assert.ok(erreur.controles.some((c) => c.niveau === "erreur" && c.message.includes("non imposable")));
  assert.equal(erreur.resultat.collectee, 0, "la TVA d'une opération hors régime France n'est pas collectée");
});

test("contrôles 4457 / 4456 : écart bloquant sur les débits, explicatif sur les encaissements", () => {
  const donnees = [donnee({ base_ht: 100, tva: 20 })];
  const mouvements = [{ compte_num: "445710", journal_code: "VE", debit: 0, credit: 60 }];
  const debits = preparerTva(entree({ tvaSurDebits: true, donnees, mouvements }));
  assert.ok(debits.controles.some((c) => c.niveau === "erreur" && c.message.includes("écart -40.00")));
  const encaissements = preparerTva(entree({ donnees, mouvements }));
  assert.ok(encaissements.controles.some((c) => c.niveau === "info" && c.message.includes("encaissées sur une autre période")));
  const cumul = preparerTva(entree({ donnees, mouvements, cumul: { donnees, mouvements: [{ compte_num: "445710", journal_code: "VE", debit: 0, credit: 10 }] } }));
  assert.ok(cumul.controles.some((c) => c.niveau === "erreur" && c.message.includes("cumulée")));
  const biens = preparerTva(entree({ donnees: [donnee({ nature: "biens", compte: "707000", base_ht: 100, tva: 20 })] }));
  assert.ok(biens.controles.some((c) => c.niveau === "alerte" && c.message.includes("livraisons de biens")));
});

test("contrôle base × taux et déclaration enregistrée divergente", () => {
  const d = preparerTva(entree({ donnees: [donnee({ base_ht: 100, tva: 25 })] }));
  assert.ok(d.controles.some((c) => c.niveau === "alerte" && c.message.includes("théorique 20.00")));
  const enr = preparerTva(
    entree({
      donnees: [donnee({ base_ht: 100, tva: 20 })],
      enregistree: { id: "x", formulaire: "CA3", debut: mars.debut, fin: mars.fin, collectee: 30, deductible: 0, credit_anterieur: 0, credit_impute: 0, acomptes: 0, tva_nette: 30, credit_a_reporter: 0, liquidee_le: "2026-04-10" },
    }),
  );
  assert.ok(enr.controles.some((c) => c.niveau === "erreur" && c.message.includes("ne correspond plus")));
});

test("réel simplifié : CA12 avec acomptes, solde et excédent", () => {
  const annee = { debut: "2025-01-01", fin: "2025-12-31", libelle: "Année 2025" };
  const base = { formulaire: "CA12" as const, regimeTva: "reel_simplifie" as const, periode: annee, donnees: [donnee({ base_ht: 10000, tva: 2000 }), donnee({ sens: "deductible", taux: null, compte: "626000", base_ht: 1500, tva: 300 })] };
  const d = preparerTva(entree({ ...base, acomptes: 600 }));
  assert.equal(d.cerfa, "3517-S-SD");
  assert.equal(ligne(d, "tva_nette").montant, 1700);
  assert.equal(ligne(d, "acomptes").montant, 600);
  assert.equal(ligne(d, "solde_a_payer").montant, 1100);
  assert.equal(ligne(d, "excedent").montant, 0);
  assert.equal(d.resultat.baseAcomptesSuivants, 1700);
  const exc = preparerTva(entree({ ...base, acomptes: 2000 }));
  assert.equal(exc.resultat.soldeAPayer, 0);
  assert.equal(exc.resultat.excedent, 300);
  assert.ok(preparerTva(entree({ ...base, formulaire: "CA3" })).controles.some((c) => c.message.includes("CA12 annuelle")));
  const gros = preparerTva(entree({ ...base, donnees: [donnee({ base_ht: 100000, tva: 20000 })] }));
  assert.ok(gros.controles.some((c) => c.message.includes("15 000")));
});

test("acomptes CA12 : 55 % / 40 %, dispense sous 1 000 €", () => {
  assert.deepEqual(acomptesCA12(999, 2026), []);
  assert.deepEqual(
    acomptesCA12(1700, 2026).map((a) => [a.date, a.montant]),
    [["2026-07-24", 935], ["2026-12-24", 680]],
  );
});

test("écriture de liquidation : équilibre et cas limites", () => {
  assert.deepEqual(ecritureLiquidation(0, 0, 0, "L"), []);
  const e = ecritureLiquidation(100, 30, 50, "L");
  assert.deepEqual(e.map((x) => [x.compteDebit, x.compteCredit, x.montant]), [["445710", "445660", 30], ["445710", "445670", 50]]);
  const credit = ecritureLiquidation(10, 30, 5, "L");
  assert.deepEqual(credit.map((x) => [x.compteDebit, x.compteCredit, x.montant]), [["445710", "445660", 10], ["445670", "445660", 20]]);
});

test("périodes : mois, trimestres, année civile, exercice décalé (CA12E)", () => {
  const m = periodesTva("CA3", 2026);
  assert.equal(m.length, 12);
  assert.deepEqual([m[1].debut, m[1].fin], ["2026-02-01", "2026-02-28"]);
  const t = periodesTva("CA3", 2026, "trimestre");
  assert.deepEqual([t[3].debut, t[3].fin], ["2026-10-01", "2026-12-31"]);
  assert.deepEqual(periodesTva("CA12", 2026)[0].debut, "2026-01-01");
  const e = periodesTva("CA12", 2026, "mois", { debut: "2025-07-01", fin: "2026-06-30" });
  assert.deepEqual([e[0].debut, e[0].fin], ["2025-07-01", "2026-06-30"]);
  assert.match(e[0].libelle, /CA12E/);
});

test("arrondi à l'euro et correspondance par millésime", () => {
  assert.equal(arrondiEuro(10.5), 11);
  assert.equal(arrondiEuro(-10.5), -11);
  assert.equal(arrondiEuro(0.4), 0);
  assert.equal(correspondance(MILLESIME_COURANT).exacte, true);
  const futur = correspondance(2031);
  assert.equal(futur.exacte, false);
  assert.equal(futur.millesime, 2026);
  assert.equal(correspondance(2026).CA3.taux_20.ligne, "08");
});
