import assert from "node:assert/strict";
import { test } from "node:test";
import { estimerIS } from "../calc";
import { impotSocietes } from "../simulateur";
import { acomptesIS, calculerIS, calendrierIS, dateLimiteLiasse, dateLimiteSolde, dureeMois, soldeIS } from "./is";

test("IS : cohérent avec le simulateur et l'estimation du tableau de bord (exercice de 12 mois)", () => {
  for (const b of [0, 1000, 42500, 42501, 69000, 250000]) {
    assert.equal(calculerIS(b, true).total, impotSocietes(b, true), `taux réduit ${b}`);
    assert.equal(calculerIS(b, false).total, impotSocietes(b, false), `taux normal ${b}`);
    assert.equal(calculerIS(b, true).total, estimerIS(b));
  }
  assert.equal(calculerIS(-500, true).total, 0);
  assert.equal(calculerIS(1000.6, true).base, 1001, "bénéfice arrondi à l'euro");
});

test("durée d'exercice et plafond proratisé", () => {
  assert.equal(dureeMois({ debut: "2026-01-01", fin: "2026-12-31" }), 12);
  assert.equal(dureeMois({ debut: "2025-07-01", fin: "2026-06-30" }), 12);
  assert.equal(dureeMois({ debut: "2026-04-01", fin: "2027-12-31" }), 21);
  assert.equal(calculerIS(100000, true, 6).plafondTauxReduit, 21250);
  assert.equal(calculerIS(100000, true, 18).baseTauxReduit, 63750);
});

test("acomptes : premier exercice, dispense sous 3 000 €, 4 × 25 %", () => {
  const ex = { debut: "2026-01-01", fin: "2026-12-31" };
  assert.equal(acomptesIS({ exercice: ex, isReference: null, isAvantDernier: null }).acomptes.length, 0);
  const dispense = acomptesIS({ exercice: ex, isReference: 3000, isAvantDernier: null });
  assert.equal(dispense.acomptes.length, 0);
  assert.match(dispense.dispense ?? "", /dispense/);
  const a = acomptesIS({ exercice: ex, isReference: 12000, isAvantDernier: null });
  assert.deepEqual(a.acomptes.map((x) => [x.date, x.montant]), [["2026-03-15", 3000], ["2026-06-15", 3000], ["2026-09-15", 3000], ["2026-12-15", 3000]]);
});

test("acomptes : 1er acompte sur N-2 tant que la liasse N-1 n'est pas due, régularisé au 2e", () => {
  const a = acomptesIS({ exercice: { debut: "2026-01-01", fin: "2026-12-31" }, isReference: 12000, isAvantDernier: 8000, finReference: "2025-12-31" });
  assert.deepEqual(a.acomptes.map((x) => x.montant), [2000, 4000, 3000, 3000]);
  const n2Faible = acomptesIS({ exercice: { debut: "2026-01-01", fin: "2026-12-31" }, isReference: 12000, isAvantDernier: 2000, finReference: "2025-12-31" });
  assert.deepEqual(n2Faible.acomptes.map((x) => x.montant), [0, 6000, 3000, 3000]);
});

test("exercice décalé : échéances fixes comprises dans l'exercice, dates de liasse et de solde", () => {
  const ex = { debut: "2025-07-01", fin: "2026-06-30" };
  const a = acomptesIS({ exercice: ex, isReference: 8000, isAvantDernier: null, finReference: "2025-06-30" });
  assert.deepEqual(a.acomptes.map((x) => x.date), ["2025-09-15", "2025-12-15", "2026-03-15", "2026-06-15"]);
  assert.ok(a.acomptes.every((x) => x.montant === 2000), "liasse N-1 (30/09/2025) déposée avant le 1er acompte : base N-1");
  assert.equal(dateLimiteLiasse("2026-06-30"), "2026-09-30");
  assert.equal(dateLimiteSolde("2026-06-30"), "2026-10-15");
  assert.equal(dateLimiteLiasse("2026-12-31"), "2027-05-04");
  assert.equal(dateLimiteSolde("2026-12-31"), "2027-05-15");
  const court = acomptesIS({ exercice: { debut: "2026-04-01", fin: "2026-10-31" }, isReference: 8000, isAvantDernier: null });
  assert.deepEqual(court.acomptes.map((x) => x.date), ["2026-06-15", "2026-09-15"]);
});

test("solde 2572 et calendrier ordonné", () => {
  const s = soldeIS(13000, 1000, 9000, "2026-12-31");
  assert.equal(s.solde, 3000);
  assert.equal(s.excedent, 0);
  const e = soldeIS(5000, 0, 9000, "2026-12-31");
  assert.equal(e.excedent, 4000);
  const ex = { debut: "2026-01-01", fin: "2026-12-31" };
  const cal = calendrierIS(ex, acomptesIS({ exercice: ex, isReference: 12000, isAvantDernier: null }).acomptes, e);
  assert.deepEqual(cal.map((x) => x.formulaire), ["2571", "2571", "2571", "2571", "2065", "2572"]);
  assert.equal(cal[5].montant, -4000);
});
