import assert from "node:assert/strict";
import { test } from "node:test";
import { bilan, compteDeResultat, type Solde } from "./etats";

// Écritures équilibrées : apport 1000, facture 1200 TTC encaissée 600, dépense 120 TTC payée,
// IS 15, exercice précédent : produit 300 encaissé (non affecté), fournisseur débiteur 5, client créditeur 7
const avant: Solde[] = [
  { compte_num: "706000", debit: 0, credit: 300 },
  { compte_num: "512000", debit: 300, credit: 0 },
];
const exercice: Solde[] = [
  { compte_num: "101300", debit: 0, credit: 1000 },
  { compte_num: "512000", debit: 1000 + 600 + 7, credit: 120 + 5 },
  { compte_num: "411000", debit: 1200, credit: 600 },
  { compte_num: "419000", debit: 0, credit: 7 },
  { compte_num: "706000", debit: 0, credit: 1000 },
  { compte_num: "445710", debit: 0, credit: 200 },
  { compte_num: "626000", debit: 100, credit: 0 },
  { compte_num: "445660", debit: 20, credit: 0 },
  { compte_num: "401000", debit: 120 + 5, credit: 120 },
  { compte_num: "695000", debit: 15, credit: 0 },
  { compte_num: "444000", debit: 0, credit: 15 },
];
const cumul: Solde[] = (() => {
  const m = new Map<string, Solde>();
  for (const s of [...avant, ...exercice]) {
    const x = m.get(s.compte_num) ?? { compte_num: s.compte_num, debit: 0, credit: 0 };
    x.debit += s.debit;
    x.credit += s.credit;
    m.set(s.compte_num, x);
  }
  return [...m.values()];
})();

test("compte de résultat", () => {
  const r = compteDeResultat(exercice);
  assert.equal(r.totalProduitsExploitation, 1000);
  assert.equal(r.totalChargesExploitation, 100);
  assert.equal(r.exploitation, 900);
  assert.equal(r.impot, 15);
  assert.equal(r.resultat, 885);
});

test("bilan équilibré, résultat antérieur isolé, reclassements", () => {
  const b = bilan(cumul, exercice);
  assert.ok(b.equilibre, `actif ${b.totalActif} ≠ passif ${b.totalPassif}`);
  const p = Object.fromEntries(b.passif.map((r) => [r.libelle, r.montant]));
  const a = Object.fromEntries(b.actif.map((r) => [r.libelle, r.montant]));
  assert.equal(p["Résultat de l'exercice"], 885);
  assert.equal(p["Résultats antérieurs non affectés"], 300);
  assert.equal(p["Capital"], 1000);
  assert.equal(a["Créances clients"], 600);
  assert.equal(a["Disponibilités"], 1782);
  assert.equal(a["Autres créances (TVA, État, associés…)"], 25); // 445660 + fournisseur débiteur
  assert.equal(p["Dettes fiscales et sociales"], 215);
  assert.equal(p["Autres dettes (associés, clients créditeurs…)"], 7);
});

test("après affectation : résultat antérieur soldé vers réserves, dividendes et report", () => {
  // exercice suivant : affectation des 300 € antérieurs (réserve 15, dividendes 200, report 85)
  const affectation: Solde[] = [
    { compte_num: "120000", debit: 300, credit: 0 },
    { compte_num: "106100", debit: 0, credit: 15 },
    { compte_num: "457000", debit: 0, credit: 200 },
    { compte_num: "110000", debit: 0, credit: 85 },
  ];
  const b = bilan([...cumul, ...affectation], exercice);
  const p = Object.fromEntries(b.passif.map((r) => [r.libelle, r.montant]));
  assert.ok(b.equilibre);
  assert.equal(p["Résultats antérieurs non affectés"], 0);
  assert.equal(p["Réserves et report à nouveau"], 100);
  assert.equal(p["Autres dettes (associés, clients créditeurs…)"], 207);
});
