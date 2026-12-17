import assert from "node:assert/strict";
import { test } from "node:test";
import { comptesActifs, compteParDefaut, detecterCompte, erreurCoordonnees, formaterIban, ibanCourt, nomCompte } from "./comptes";

const comptes = [
  { id: "principal", libelle: "Compte principal", iban: "FR7630006000011234567890189", compte_num: "512000", par_defaut: true, archive: false },
  { id: "qonto", libelle: "Qonto", iban: "FR14 2004 1010 0505 0001 3M02 606", compte_num: "512101", par_defaut: false, archive: false },
  { id: "livret", libelle: "Livret", iban: "", compte_num: "512102", par_defaut: false, archive: true },
];

test("affichage des IBAN et des comptes", () => {
  assert.equal(formaterIban("fr7630006000011234567890189"), "FR76 3000 6000 0112 3456 7890 189");
  assert.equal(ibanCourt("FR7630006000011234567890189"), "FR76 •••• 0189");
  assert.equal(nomCompte(comptes[1]), "Qonto (512101)");
  assert.equal(compteParDefaut(comptes)?.id, "principal");
  assert.deepEqual(comptesActifs([comptes[1], comptes[2], comptes[0]]).map((c) => c.id), ["principal", "qonto"]);
});

test("contrôle des coordonnées", () => {
  assert.equal(erreurCoordonnees("Qonto", "FR1420041010050500013M02606", "QNTOFRP1"), null);
  assert.equal(erreurCoordonnees("Livret", "", ""), null);
  assert.match(erreurCoordonnees(" ", "", "") ?? "", /Libellé/);
  assert.match(erreurCoordonnees("X", "FR7630006000011234567890188", "") ?? "", /IBAN invalide/);
  assert.match(erreurCoordonnees("X", "", "QNTO") ?? "", /BIC invalide/);
});

test("compte d'un relevé : IBAN, banque + guichet + compte, numéro seul", () => {
  assert.equal(detecterCompte({ iban: "FR1420041010050500013M02606" }, comptes)?.id, "qonto");
  assert.equal(detecterCompte({ banque: "30006", guichet: "00001", compte: "12345678901" }, comptes)?.id, "principal");
  assert.equal(detecterCompte({ compte: "0500013M026" }, comptes)?.id, "qonto");
  assert.equal(detecterCompte({ compte: "12345678901" }, comptes)?.id, "principal");
  assert.equal(detecterCompte({ iban: "DE89370400440532013000" }, comptes), null);
  assert.equal(detecterCompte({ compte: "123" }, comptes), null);
  assert.equal(detecterCompte(null, comptes), null);
  // Ambigu : deux comptes correspondent → aucun choix automatique
  const doubles = [comptes[0], { ...comptes[0], id: "copie" }];
  assert.equal(detecterCompte({ iban: "FR7630006000011234567890189" }, doubles), null);
});
