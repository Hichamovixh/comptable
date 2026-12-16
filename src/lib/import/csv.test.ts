import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cleNom,
  decoderFichier,
  decouperCsv,
  detecterSeparateur,
  lireCorrespondance,
  lireFichierCsv,
  lireNombre,
  LIGNES_MAX,
  proposerCorrespondance,
  sirenValide,
  TAILLE_MAX_OCTETS,
} from "./csv";
import { CHAMPS_CLIENTS } from "./clients";

const utf8 = (s: string) => new TextEncoder().encode(s);

test("encodage : UTF-8 avec et sans BOM, Windows-1252, UTF-16", () => {
  const texte = "Nom;Ville\nÉlodie Café;Orléans\n";
  assert.deepEqual(decoderFichier(utf8(texte)), { texte, encodage: "utf-8" });
  const avecBom = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8(texte)]);
  assert.deepEqual(decoderFichier(avecBom), { texte, encodage: "utf-8-bom" });
  // Windows-1252 : É = 0xC9, é = 0xE9, « œ » = 0x9C (absent de Latin-1)
  const cp1252 = new Uint8Array([...utf8("Nom\n"), 0xc9, 0x6c, 0x9c, 0x0a]);
  assert.deepEqual(decoderFichier(cp1252), { texte: "Nom\nÉlœ\n", encodage: "windows-1252" });
  const utf16 = new Uint8Array([0xff, 0xfe, ...[..."Nom\tVille"].flatMap((c) => [c.charCodeAt(0), 0])]);
  assert.deepEqual(decoderFichier(utf16), { texte: "Nom\tVille", encodage: "utf-16le" });
});

test("séparateur : point-virgule, virgule, tabulation, sans se laisser tromper par la virgule décimale", () => {
  assert.equal(detecterSeparateur("Désignation;Prix HT;TVA\nAudit;650,00;20\nConseil;1 200,50;20\n"), ";");
  assert.equal(detecterSeparateur("name,city,zip\nACME,Paris,75001\n\"Dupont, fils\",Lyon,69001\n"), ",");
  assert.equal(detecterSeparateur("Nom\tVille\nACME\tParis\n"), "\t");
  // Une seule colonne : point-virgule par défaut
  assert.equal(detecterSeparateur("Nom\nACME\n"), ";");
});

test("découpage RFC 4180 : guillemets, guillemets doublés, saut de ligne dans un champ, lignes vides", () => {
  const lignes = decouperCsv('Nom;Adresse\r\n"Dupont ""et fils""";"12 rue A\nBât. B"\r\n\r\n;\r\nACME;Paris', ";");
  assert.deepEqual(lignes, [
    ["Nom", "Adresse"],
    ['Dupont "et fils"', "12 rue A\nBât. B"],
    ["ACME", "Paris"],
  ]);
});

test("lecture complète et plafonds (taille, nombre de lignes, fichier Excel binaire)", () => {
  const f = lireFichierCsv(utf8("Nom,Ville\nACME,Paris\nBeta,Lyon\n"));
  assert.equal(f.separateur, ",");
  assert.deepEqual(f.entetes, ["Nom", "Ville"]);
  assert.equal(f.lignes.length, 2);
  assert.throws(() => lireFichierCsv(new Uint8Array(0)), /vide/);
  assert.throws(() => lireFichierCsv(utf8("Nom\n")), /Aucune ligne/);
  assert.throws(() => lireFichierCsv(new Uint8Array(TAILLE_MAX_OCTETS + 1).fill(65)), /1 Mo maximum/);
  const trop = "Nom\n" + Array.from({ length: LIGNES_MAX + 1 }, (_, i) => `C${i}`).join("\n");
  assert.throws(() => lireFichierCsv(utf8(trop)), /2 000 maximum/);
  assert.throws(() => lireFichierCsv(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00, 0x0a, 0x41])), /CSV/);
});

test("nombres au format français et anglais", () => {
  assert.equal(lireNombre("1 234,56"), 1234.56);
  assert.equal(lireNombre("1.234,56 €"), 1234.56);
  assert.equal(lireNombre("1,234.56"), 1234.56);
  assert.equal(lireNombre("650"), 650);
  assert.equal(lireNombre("-12,5"), -12.5);
  assert.equal(lireNombre("(12,50)"), -12.5);
  assert.equal(lireNombre("12,50-"), -12.5);
  assert.equal(lireNombre("1 000,00"), 1000);
  assert.equal(lireNombre(""), null);
  assert.equal(lireNombre("abc"), null);
  assert.equal(lireNombre("12a"), null);
});

test("clé de nom : accents, casse, ponctuation, ligatures", () => {
  assert.equal(cleNom("Société Générale S.A."), "societe generale s a");
  assert.equal(cleNom("  SOCIETE   GENERALE s-a "), "societe generale s a");
  assert.equal(cleNom("Œuvre & Cœur"), "oeuvre coeur");
  assert.equal(cleNom("ÉLÉPHANT Bleu"), "elephant bleu");
});

test("SIREN : clé de Luhn", () => {
  assert.equal(sirenValide("552032534"), true);
  assert.equal(sirenValide("552032535"), false);
  assert.equal(sirenValide("55203253"), false);
});

test("correspondance proposée : titres variés, une colonne par champ, puis contrôle du formulaire", () => {
  const entetes = ["Code client", "Raison sociale", "N° SIRET", "Adresse 1", "CP", "Ville", "E-mail", "Tél.", "Nom du contact"];
  const c = proposerCorrespondance(entetes, CHAMPS_CLIENTS);
  assert.equal(c.nom, 1);
  assert.equal(c.siren, 2);
  assert.equal(c.adresse, 3);
  assert.equal(c.code_postal, 4);
  assert.equal(c.ville, 5);
  assert.equal(c.email, 6);
  assert.equal(c.telephone, 7);
  assert.equal(c.pays, -1);
  // Formulaire : JSON relu, bornes et doublons contrôlés
  assert.deepEqual(lireCorrespondance(JSON.stringify({ nom: 1, siren: 2, inconnu: 3 }), CHAMPS_CLIENTS, 9).nom, 1);
  assert.equal(lireCorrespondance(JSON.stringify({ nom: 1, siren: 42 }), CHAMPS_CLIENTS, 9).siren, -1);
  assert.throws(() => lireCorrespondance(JSON.stringify({ siren: 2 }), CHAMPS_CLIENTS, 9), /obligatoire « Nom/);
  assert.throws(() => lireCorrespondance(JSON.stringify({ nom: 1, ville: 1 }), CHAMPS_CLIENTS, 9), /deux champs/);
  assert.throws(() => lireCorrespondance("pas du json", CHAMPS_CLIENTS, 9), /illisible/);
});
