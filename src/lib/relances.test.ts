import assert from "node:assert/strict";
import { test } from "node:test";
import { niveauDu, sujetRelance, texteRelance } from "./relances";

const infos = { numero: "FA-2026-0001", dateEmission: "2026-10-01", echeance: "2026-10-31", reste: 1200, entreprise: "HD Conseil", lien: "https://x/p/abc", iban: "FR76...", tauxPenalites: "3 fois le taux d'intérêt légal", professionnel: true };

test("paliers", () => {
  assert.equal(niveauDu(0), 0);
  assert.equal(niveauDu(2), 0);
  assert.equal(niveauDu(3), 1);
  assert.equal(niveauDu(15), 2);
  assert.equal(niveauDu(45), 3);
});

test("ton progressif et mentions légales", () => {
  assert.match(sujetRelance(1, infos), /^Rappel/);
  assert.match(texteRelance(1, infos), /simple oubli/);
  assert.doesNotMatch(texteRelance(1, infos), /40 €/);
  assert.match(texteRelance(2, infos), /40 €/);
  assert.match(texteRelance(3, infos), /recouvrement/);
  assert.doesNotMatch(texteRelance(3, { ...infos, professionnel: false }), /40 €/);
  assert.match(texteRelance(2, infos), /FA-2026-0001/);
  assert.match(texteRelance(2, infos), /https:\/\/x\/p\/abc/);
});
