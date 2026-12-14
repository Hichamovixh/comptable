import assert from "node:assert/strict";
import { test } from "node:test";
import { cheminArchive, nomFichierFacture } from "./chemin";

const E = "0f8fad5b-d9cb-469f-a165-70867728950e";

test("nom de fichier", () => {
  assert.equal(nomFichierFacture("FA-2026-0001", "pdf"), "FA-2026-0001.pdf");
  assert.equal(nomFichierFacture("FA/2026 01", "xml"), "FA_2026_01.xml");
});

test("chemin d'archive", () => {
  assert.equal(cheminArchive(E, "2026-03-15", "FA-2026-0001"), `${E}/2026/FA-2026-0001.pdf`);
  assert.equal(cheminArchive(E, "2026-03-15", "FA-2026-0001", "a1b2-c3"), `${E}/2026/FA-2026-0001-a1b2c3.pdf`);
  assert.equal(cheminArchive(E, null, "FA-1"), `${E}/sans-date/FA-1.pdf`);
  // Aucun moyen de sortir du dossier de l'entreprise
  assert.equal(cheminArchive(E, "2026-01-01", "../../x"), `${E}/2026/______x.pdf`);
  assert.throws(() => cheminArchive("../autre", "2026-01-01", "FA-1"));
});
