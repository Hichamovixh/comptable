import assert from "node:assert/strict";
import { test } from "node:test";
import { compteAmortissement, exercicesDepuis, jours360, planAmortissement } from "./amortissement";

test("jours 30/360", () => {
  assert.equal(jours360("2026-01-01", "2026-12-31"), 360);
  assert.equal(jours360("2026-04-15", "2026-12-31"), 256);
  assert.equal(jours360("2026-02-01", "2026-02-28"), 28);
});

test("ordinateur 1 500 € sur 3 ans mis en service le 15/04", () => {
  const ex = exercicesDepuis({ debut: "2026-01-01", fin: "2026-12-31" }, 6);
  const plan = planAmortissement({ valeur: 1500, miseEnService: "2026-04-15", dureeMois: 36 }, ex);
  assert.deepEqual(plan.map((l) => l.dotation), [355.56, 500, 500, 144.44]);
  assert.equal(plan.at(-1)!.vnc, 0);
  assert.equal(plan.reduce((s, l) => s + l.dotation, 0), 1500);
});

test("exercice décalé et mise en service en début d'exercice", () => {
  const ex = exercicesDepuis({ debut: "2026-07-01", fin: "2027-06-30" }, 3);
  const plan = planAmortissement({ valeur: 1200, miseEnService: "2026-07-01", dureeMois: 24 }, ex);
  assert.deepEqual(plan.map((l) => l.dotation), [600, 600]);
});

test("comptes d'amortissement", () => {
  assert.equal(compteAmortissement("218300"), "281830");
  assert.equal(compteAmortissement("205000"), "280500");
});
