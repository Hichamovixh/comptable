import assert from "node:assert/strict";
import { test } from "node:test";
import { analyserBalance, CHAMPS_BALANCE, normaliserCompte, synthetiserBalance, verifierCorrespondanceBalance } from "./balance";
import { lireFichierCsv, proposerCorrespondance } from "./csv";

const fichier = (s: string) => lireFichierCsv(new TextEncoder().encode(s));

test("numéros de compte de l'autre logiciel ramenés au plan à 6 chiffres", () => {
  assert.deepEqual(normaliserCompte("512"), { compte: "512000", note: undefined });
  assert.deepEqual(normaliserCompte("41100000"), { compte: "411000", note: undefined });
  assert.equal(normaliserCompte("51210001").compte, "512100");
  assert.match(normaliserCompte("51210001").note ?? "", /regroupé/);
  assert.equal(normaliserCompte("411DUPONT").compte, "411000");
  assert.match(normaliserCompte("411DUPONT").note ?? "", /auxiliaire/);
  assert.match(normaliserCompte("CDUPONT").erreur ?? "", /compte général/);
  assert.match(normaliserCompte("801000").erreur ?? "", /classes 1 à 7/);
  assert.match(normaliserCompte("12").erreur ?? "", /trop court/);
  assert.equal(normaliserCompte("Total classe 4").ignorer, true);
  assert.equal(normaliserCompte("", "").ignorer, true);
  assert.equal(normaliserCompte("4", "Total classe 4").ignorer, true);
});

test("balance débit / crédit : équilibre, résultat N-1 regroupé, lignes de total ignorées", () => {
  const f = fichier(
    [
      "Compte;Intitulé;Solde débiteur;Solde créditeur",
      "101300;Capital;;1 000,00",
      "512000;Banque;3 500,00;",
      "411DUPONT;Client Dupont;1 200,00;",
      "401000;Fournisseurs;;700,00",
      "706000;Prestations;;10 000,00",
      "604000;Achats;7 000,00;",
      "Total;;11 700,00;11 700,00",
    ].join("\n"),
  );
  const c = proposerCorrespondance(f.entetes, CHAMPS_BALANCE);
  assert.equal(c.debit, 2);
  assert.equal(c.credit, 3);
  assert.equal(verifierCorrespondanceBalance(c), null);
  const a = analyserBalance(f.lignes, c);
  assert.equal(a[6].valeurs, null);
  const s = synthetiserBalance(a);
  assert.equal(s.totalDebit, 11700);
  assert.equal(s.totalCredit, 11700);
  assert.equal(s.ecart, 0);
  assert.equal(s.resultat, 3000);
  assert.deepEqual(s.comptes, [
    { compte: "101300", debit: 0, credit: 1000 },
    { compte: "120000", debit: 0, credit: 3000 },
    { compte: "401000", debit: 0, credit: 700 },
    { compte: "411000", debit: 1200, credit: 0 },
    { compte: "512000", debit: 3500, credit: 0 },
  ]);
});

test("balance en solde signé, perte et déséquilibre détecté", () => {
  const f = fichier(["Compte,Solde", "101300,-1000", "512000,800.10", "601000,300", "706000,-100", "455000,-0.05"].join("\n"));
  const c = proposerCorrespondance(f.entetes, CHAMPS_BALANCE);
  assert.equal(c.solde, 1);
  assert.equal(verifierCorrespondanceBalance(c), null);
  const s = synthetiserBalance(analyserBalance(f.lignes, c));
  assert.equal(s.resultat, -200);
  assert.equal(s.ecart, 0.05);
  assert.deepEqual(s.comptes.find((x) => x.compte === "129000"), { compte: "129000", debit: 200, credit: 0 });
  assert.equal(verifierCorrespondanceBalance({ compte: 0, libelle: -1, debit: -1, credit: -1, solde: -1 }), "Reliez les colonnes Débit et Crédit, ou la colonne Solde");
  assert.match(verifierCorrespondanceBalance({ compte: 0, libelle: -1, debit: 1, credit: -1, solde: 2 }) ?? "", /pas les deux/);
});

test("balance : montants illisibles et négatifs", () => {
  const f = fichier(["Compte;Débit;Crédit", "512000;abc;", "455000;-50;", "101000;;100"].join("\n"));
  const a = analyserBalance(f.lignes, proposerCorrespondance(f.entetes, CHAMPS_BALANCE));
  assert.match(a[0].erreurs[0], /Débit illisible/);
  assert.deepEqual(a[1].valeurs, { compte: "455000", libelle: "", debit: 0, credit: 50 });
  assert.equal(synthetiserBalance(a).lignesEnErreur, 1);
});
