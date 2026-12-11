import assert from "node:assert/strict";
import { test } from "node:test";
import { contenuEpc, ibanValide } from "./epc";

test("IBAN", () => {
  assert.equal(ibanValide("FR76 3000 6000 0112 3456 7890 189"), true);
  assert.equal(ibanValide("FR7630006000011234567890188"), false);
  assert.equal(ibanValide("DE89370400440532013000"), true);
  assert.equal(ibanValide("pas un iban"), false);
});

test("contenu EPC", () => {
  const c = contenuEpc({ beneficiaire: "HD Conseil Société", iban: "FR7630006000011234567890189", bic: "AGRIFRPP", montant: 1869.09, reference: "FA-2026-0001" });
  assert.ok(c);
  const l = c!.split("\n");
  assert.deepEqual(l.slice(0, 4), ["BCD", "002", "1", "SCT"]);
  assert.equal(l[4], "AGRIFRPP");
  assert.equal(l[5], "HD Conseil Societe");
  assert.equal(l[6], "FR7630006000011234567890189");
  assert.equal(l[7], "EUR1869.09");
  assert.equal(l[10], "FA-2026-0001");
  assert.equal(contenuEpc({ beneficiaire: "X", iban: "FR7630006000011234567890188", montant: 10, reference: "r" }), null);
  assert.equal(contenuEpc({ beneficiaire: "X", iban: "FR7630006000011234567890189", montant: 0, reference: "r" }), null);
  assert.equal(contenuEpc({ beneficiaire: "X", iban: "FR7630006000011234567890189", bic: "??", montant: 5, reference: "r" })!.split("\n")[4], "");
});
