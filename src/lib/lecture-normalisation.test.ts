import assert from "node:assert/strict";
import { test } from "node:test";
import { normaliserLecture } from "./lecture-normalisation";

test("normalisation : arrondis, cohérence, compte et date contrôlés", () => {
  const base = {
    lisible: true, fournisseur: "  OVHcloud  ", date: "2026-11-03", numero: "FR123", libelle: "Hébergement VPS",
    montant_ht: 10.004, montant_tva: 2.001, montant_ttc: 12.0, taux_tva_principal: "20" as const, compte: "651000", remarque: "",
  };
  const ok = normaliserLecture(base, ["651000", "606400"]);
  assert.equal(ok.montant_ht, 10);
  assert.equal(ok.fournisseur, "OVHcloud");
  assert.equal(ok.compte, "651000");
  assert.equal(ok.remarque, "");

  const ko = normaliserLecture({ ...base, montant_ttc: 15, compte: "999999", date: "03/11/2026", montant_tva: -1 }, ["651000"]);
  assert.equal(ko.compte, "");
  assert.equal(ko.date, "");
  assert.equal(ko.montant_tva, 0);
  assert.match(ko.remarque, /incohérents/);
});
