import assert from "node:assert/strict";
import { test } from "node:test";
import { indemniteAnnuelle, indemnitePeriode, puissanceBareme } from "./bareme-km";

test("barème par tranche", () => {
  assert.equal(indemniteAnnuelle(4000, 5, false), 2544);        // 4000 × 0,636
  assert.equal(indemniteAnnuelle(10000, 5, false), 4965);       // 10000 × 0,357 + 1395
  assert.equal(indemniteAnnuelle(25000, 7, false), 11750);      // 25000 × 0,470
  assert.equal(indemniteAnnuelle(4000, 5, true), 3052.8);       // + 20 % électrique
  assert.equal(puissanceBareme(9), 7);
  assert.equal(puissanceBareme(2), 3);
});

test("mensualisation : la somme des mois égale l'annuel, même en changeant de tranche", () => {
  const mois = [1200, 1500, 900, 2100, 1800, 1300];
  let avant = 0;
  let total = 0;
  for (const km of mois) {
    total += indemnitePeriode(avant, km, 5, false);
    avant += km;
  }
  assert.equal(Math.round(total * 100) / 100, indemniteAnnuelle(avant, 5, false));
});
