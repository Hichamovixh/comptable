import assert from "node:assert/strict";
import { test } from "node:test";
import { devinerCompte, devinerFournisseur, rapprochementsCertains, suggererDepenses, suggererFactures, type OperationBancaire } from "./suggestions";

const op = (montant: number, libelle: string, id = "o"): OperationBancaire => ({
  id, date_operation: "2026-11-25", libelle, montant, statut: "a_traiter", paiement_id: null, depense_id: null, od_id: null,
});
const factures = [
  { id: "f1", numero: "FA-2026-0001", client: "ACME Industrie SAS", reste: 1869.09, date_emission: "2026-11-20" },
  { id: "f2", numero: "FA-2026-0002", client: "Beta Conseil", reste: 1869.09, date_emission: "2026-11-21" },
  { id: "f3", numero: "FA-2026-0003", client: "Gamma", reste: 500, date_emission: "2026-12-01" },
];

test("facture : numéro + montant prioritaires", () => {
  const s = suggererFactures(op(1869.09, "VIR SEPA ACME FA 2026 0001"), factures);
  assert.equal(s[0].cible.id, "f1");
  assert.ok(s[0].raisons.includes("numéro dans le libellé"));
});

test("facture : montant identique sans numéro → client départage", () => {
  const s = suggererFactures(op(1869.09, "VIREMENT BETA CONSEIL"), factures);
  assert.equal(s[0].cible.id, "f2");
});

test("facture : jamais pour un débit ni au-delà du reste dû", () => {
  assert.equal(suggererFactures(op(-1869.09, "FA-2026-0001"), factures).length, 0);
  assert.equal(suggererFactures(op(5000, "FA-2026-0003"), factures).length, 0);
});

test("rapprochement automatique : uniquement les cas certains", () => {
  const r = rapprochementsCertains([op(1869.09, "VIR ACME FA-2026-0001", "a"), op(1869.09, "VIR INCONNU", "b")], factures);
  assert.deepEqual(r, [{ op: "a", facture: "f1" }]);
});

test("dépense : montant exact + fournisseur", () => {
  const s = suggererDepenses(op(-12, "PRLV SEPA OVH SAS"), [
    { id: "d1", fournisseur: "OVH", libelle: "", ttc: 12, date_depense: "2026-11-20", compte: "651000" },
    { id: "d2", fournisseur: "Free", libelle: "", ttc: 12, date_depense: "2026-11-20", compte: "626000" },
    { id: "d3", fournisseur: "OVH", libelle: "", ttc: 13, date_depense: "2026-11-20", compte: "651000" },
  ]);
  assert.deepEqual(s.map((x) => x.cible.id), ["d1", "d2"]);
});

test("catégorie : historique puis règles", () => {
  assert.equal(devinerCompte("CB MON FOURNISSEUR X", [{ fournisseur: "Mon Fournisseur", compte: "604000" }]), "604000");
  assert.equal(devinerCompte("PRLV URSSAF ILE DE FRANCE", []), "645000");
  assert.equal(devinerCompte("CB SNCF INTERNET", []), "625100");
  assert.equal(devinerCompte("XYZ INCONNU", []), null);
});

test("fournisseur lisible", () => {
  assert.equal(devinerFournisseur("PRLV SEPA OVH SAS REF:123"), "OVH SAS");
  assert.equal(devinerFournisseur("CB AMAZON PAYMENTS 21/11"), "AMAZON PAYMENTS");
});

test("suggestions limitées au compte bancaire de la facture", () => {
  const surQonto = { ...op(1869.09, "VIR SEPA ACME FA 2026 0001", "q"), compte_bancaire_id: "qonto" };
  const fs = [
    { ...factures[0], compte_bancaire_id: "principal" },
    { ...factures[1], compte_bancaire_id: "qonto" },
  ];
  assert.deepEqual(suggererFactures(surQonto, fs).map((s) => s.cible.id), ["f2"]);
  // Facture antérieure (compte inconnu) : proposée sur tout compte
  assert.equal(suggererFactures(surQonto, [factures[0]])[0].cible.id, "f1");
  // Rapprochement automatique : jamais sur un autre compte que celui de la facture
  assert.deepEqual(rapprochementsCertains([surQonto], [fs[0]]), []);
  assert.deepEqual(rapprochementsCertains([{ ...surQonto, compte_bancaire_id: "principal" }], [fs[0]]), [{ op: "q", facture: "f1" }]);
});
