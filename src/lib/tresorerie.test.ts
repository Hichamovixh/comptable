import assert from "node:assert/strict";
import { test } from "node:test";
import { dateSuivante, occurrences } from "./recurrence";
import { projeterTresorerie } from "./tresorerie";

test("calendrier des récurrences", () => {
  assert.equal(dateSuivante("2026-01-31", "mensuel", 28), "2026-02-28");
  assert.equal(dateSuivante("2026-11-05", "trimestriel", 5), "2027-02-05");
  assert.equal(dateSuivante("2026-12-01", "annuel", 1), "2027-12-01");
  assert.deepEqual(occurrences("2026-12-05", "mensuel", 5, "2027-03-01"), ["2026-12-05", "2027-01-05", "2027-02-05"]);
  assert.deepEqual(occurrences("2026-12-05", "mensuel", 5, "2027-03-01", "2027-01-10"), ["2026-12-05", "2027-01-05"]);
});

test("projection : solde, retards, charges et point bas", () => {
  const r = projeterTresorerie({
    aujourdhui: "2026-12-01",
    solde: 1000,
    chargesMensuelles: 0,
    mouvements: [
      { date: "2026-11-15", montant: 500, libelle: "FA-1 en retard", categorie: "client" },
      { date: "2026-12-10", montant: -2000, libelle: "TVA", categorie: "fiscal" },
      { date: "2027-01-20", montant: 3000, libelle: "FA-2", categorie: "client" },
      { date: "2027-06-01", montant: 9999, libelle: "Hors horizon", categorie: "client" },
    ],
  });
  assert.equal(r.points.length, 14);
  assert.equal(r.points[0].solde, 1000);
  // retard encaissé à J+7 (08/12), TVA le 10/12 : semaine 2 = 1000 + 500 - 2000
  assert.equal(r.points[2].solde, -500);
  assert.equal(r.minimum.solde, -500);
  assert.equal(r.soldeFinal, 2500);
  assert.ok(r.mouvements.find((m) => m.libelle === "FA-1 en retard")?.enRetard);
  assert.equal(r.mouvements.some((m) => m.libelle === "Hors horizon"), false);
});

test("charges moyennes réparties chaque semaine", () => {
  const r = projeterTresorerie({ aujourdhui: "2026-12-01", solde: 0, chargesMensuelles: 1300, mouvements: [] });
  assert.equal(r.mouvements.length, 13);
  assert.equal(Math.round(r.sorties), 3900);
});
