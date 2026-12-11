import assert from "node:assert/strict";
import { test } from "node:test";
import { categorieRegime, mentionRegime, regimeSuggere } from "./tva-internationale";

test("régime proposé selon le pays", () => {
  assert.equal(regimeSuggere("FR", true), "france");
  assert.equal(regimeSuggere("RE", true), "france");
  assert.equal(regimeSuggere("BE", true), "ue_services");
  assert.equal(regimeSuggere("DE", true, "biens"), "ue_biens");
  assert.equal(regimeSuggere("BE", false), "france"); // particulier UE : TVA française (règle générale)
  assert.equal(regimeSuggere("CH", true), "hors_ue");
  assert.equal(regimeSuggere("US", false), "hors_ue");
});

test("mentions et catégories", () => {
  assert.match(mentionRegime("ue_services", "services")!, /283-2/);
  assert.match(mentionRegime("hors_ue", "biens")!, /262 I/);
  assert.equal(mentionRegime("france", "services"), null);
  assert.equal(categorieRegime("ue_services")!.code, "AE");
  assert.equal(categorieRegime("france"), null);
});
