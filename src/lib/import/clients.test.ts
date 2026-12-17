import assert from "node:assert/strict";
import { test } from "node:test";
import { analyserArticles, cleArticle, CHAMPS_CATALOGUE, lireTaux } from "./catalogue";
import { analyserClients, CHAMPS_CLIENTS } from "./clients";
import { formuleTableur, lignesImportables, lireFichierCsv, proposerCorrespondance } from "./csv";

const fichier = (s: string) => lireFichierCsv(new TextEncoder().encode(s));

test("clients : erreurs ligne par ligne, SIRET ramené au SIREN, particulier", () => {
  const f = fichier(
    [
      "Raison sociale;SIREN;TVA;Email;Type",
      "ACME;552 032 534;FR40552032534;compta@acme.fr;",
      ";443061841;;;",
      "Beta;552032535;;;",
      "Gamma;12345;;;",
      "Delta;55203253400012;;pas-un-email;",
      "Jean Martin;;;jean@martin.fr;Particulier",
      "Epsilon;;F1;;",
    ].join("\n"),
  );
  const c = proposerCorrespondance(f.entetes, CHAMPS_CLIENTS);
  const a = analyserClients(f.lignes, c, []);
  assert.deepEqual(a[0].erreurs, []);
  assert.equal(a[0].valeurs.siren, "552032534");
  assert.equal(a[0].valeurs.est_professionnel, true);
  assert.equal(a[0].valeurs.pays, "France");
  assert.deepEqual(a[1].erreurs, ["Nom vide"]);
  assert.equal(a[1].ligne, 3);
  assert.match(a[2].erreurs[0], /clé de contrôle/);
  assert.match(a[3].erreurs[0], /9 chiffres/);
  assert.match(a[4].avertissements[0], /SIRET/);
  assert.equal(a[4].valeurs.siren, "552032534");
  assert.match(a[4].erreurs[0], /Email invalide/);
  assert.equal(a[5].valeurs.est_professionnel, false);
  assert.match(a[6].erreurs[0], /TVA invalide/);
});

test("clients : doublons dans le fichier et avec l'existant (SIREN puis nom normalisé, homonymes distincts)", () => {
  const f = fichier(
    [
      "Nom;SIREN",
      "ACME;552032534",
      "Acmé SAS;552032534",
      "Société Générale;",
      "SOCIETE GENERALE;",
      "Dupont;443061841",
      "Dupont;732829320",
      "Martin;",
    ].join("\n"),
  );
  const c = proposerCorrespondance(f.entetes, CHAMPS_CLIENTS);
  const a = analyserClients(f.lignes, c, [{ nom: "Martin", siren: "" }, { nom: "Autre nom", siren: "443061841" }]);
  assert.equal(a[0].doublonFichier, undefined);
  assert.equal(a[1].doublonFichier, 2); // même SIREN que la ligne 2
  assert.equal(a[3].doublonFichier, 4); // même nom normalisé que la ligne 4
  assert.equal(a[4].doublonExistant, "Autre nom"); // SIREN déjà enregistré
  assert.equal(a[5].doublonFichier, undefined); // homonyme avec un autre SIREN
  assert.equal(a[5].doublonExistant, undefined);
  assert.equal(a[6].doublonExistant, "Martin");
  assert.equal(lignesImportables(a).length, 5);
});

test("catalogue : taux de TVA, prix, franchise, doublons", () => {
  const f = fichier(
    [
      "Désignation;Prix HT;Unité;TVA",
      "Audit M365;650,00;j;20 %",
      "Livre;12;u;5,5",
      "Formation;1 200;j;0,2",
      "Logiciel;99;mois;19,6",
      ";10;u;20",
      "Remise;-50;;20",
      "Gratuit;;;20",
      "  audit m365 ;700;j;20",
      "Presse;2,50;u;0,021",
    ].join("\n"),
  );
  const c = proposerCorrespondance(f.entetes, CHAMPS_CATALOGUE);
  assert.deepEqual(c, { designation: 0, prix_unitaire_ht: 1, unite: 2, taux_tva: 3 });
  const a = analyserArticles(f.lignes, c, ["livre"], false);
  assert.deepEqual(a[0].valeurs, { designation: "Audit M365", unite: "j", prix_unitaire_ht: 650, taux_tva: 20 });
  assert.equal(a[1].doublonExistant, "Livre");
  assert.equal(a[2].valeurs.taux_tva, 20);
  assert.equal(a[2].valeurs.prix_unitaire_ht, 1200);
  assert.match(a[3].erreurs[0], /non autorisé/);
  assert.deepEqual(a[4].erreurs, ["Désignation vide"]);
  assert.match(a[5].erreurs[0], /négatif/);
  assert.deepEqual(a[6].erreurs, ["Prix HT manquant"]);
  assert.equal(a[7].doublonFichier, 2);
  assert.equal(a[8].valeurs.taux_tva, 2.1);
  // Franchise : taux ramené à 0
  const fr = analyserArticles(f.lignes, c, [], true);
  assert.equal(fr[0].valeurs.taux_tva, 0);
  assert.match(fr[0].avertissements[0], /Franchise/);
  assert.equal(cleArticle("  Audit M365 "), "audit m365");
  assert.equal(lireTaux("5.5%"), 5.5);
  assert.equal(lireTaux("0,055"), 5.5);
  assert.equal(lireTaux("vingt"), null);
});

test("formules de tableur refusées à l'import (aperçu et serveur), valeurs légitimes acceptées", () => {
  for (const v of ["=HYPERLINK(\"http://x\")", "@SUM(1+1)", "+cmd|' /C calc'!A0", "-2+3+cmd|' /C calc'!A0", "  =1+1"]) {
    assert.equal(formuleTableur(v), true, v);
  }
  for (const v of ["ACME", "+33 1 23 45 67 89", "+33 (0)6 12 34 56 78", "-12,50", "Audit = conseil", "12 rue de la Paix - Bât. B", ""]) {
    assert.equal(formuleTableur(v), false, v);
  }
  const f = fichier(["Raison sociale;Téléphone;Ville", "=HYPERLINK(\"http://x\");;Paris", "ACME;+33 1 23 45 67 89;@SUM(1)", "Beta;+33 1 23 45 67 89;Lyon"].join("\n"));
  const a = analyserClients(f.lignes, proposerCorrespondance(f.entetes, CHAMPS_CLIENTS), []);
  assert.match(a[0].erreurs[0], /^Nom « =HYPERLINK.*formule de tableur/);
  assert.match(a[1].erreurs[0], /^Ville « @SUM\(1\) » refusé/);
  assert.deepEqual(a[2].erreurs, []);
  const g = fichier(["Désignation;Prix HT", "-2+3+cmd|' /C calc'!A0;10", "Audit;10"].join("\n"));
  const b = analyserArticles(g.lignes, proposerCorrespondance(g.entetes, CHAMPS_CATALOGUE), [], false);
  assert.match(b[0].erreurs[0], /^Désignation .*formule de tableur/);
  assert.deepEqual(b[1].erreurs, []);
});
