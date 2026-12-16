import assert from "node:assert/strict";
import { test } from "node:test";
import { calculerTotaux } from "./calc";
import { arrondi2, prestationFr } from "./format";

test("arrondi au centime comme round(x, 2) de PostgreSQL", () => {
  assert.equal(arrondi2(1.005), 1.01);
  assert.equal(arrondi2(2.345), 2.35);
  assert.equal(arrondi2(-2.345), -2.35); // demi loin de zéro (Math.round donnait -2,34)
  assert.equal(arrondi2(-1.005), -1.01);
  assert.equal(arrondi2(-0.004), 0);
  assert.ok(!Object.is(arrondi2(-0.001), -0)); // pas de « -0,00 € »
  assert.equal(arrondi2(1234567.895), 1234567.9);
  assert.equal(arrondi2(0.1 + 0.2), 0.3);
});

test("remise négative : totaux identiques au calcul SQL", () => {
  // SQL : round(1.5 * -10.01, 2) = round(-15.015, 2) = -15.02 ; base 84.98 ; TVA 17.00
  const t = calculerTotaux([
    { designation: "Remise", quantite: 1.5, unite: "", prix_unitaire_ht: -10.01, taux_tva: 20 },
    { designation: "B", quantite: 1, unite: "", prix_unitaire_ht: 100, taux_tva: 20 },
  ]);
  assert.deepEqual([t.total_ht, t.total_tva, t.total_ttc], [84.98, 17, 101.98]);
});

test("date du jour en France", async () => {
  const { aujourdhui } = await import("./format");
  assert.equal(aujourdhui(new Date("2026-12-31T23:30:00Z")), "2027-01-01"); // 0 h 30 à Paris (hiver)
  assert.equal(aujourdhui(new Date("2026-07-14T22:15:00Z")), "2026-07-15"); // 0 h 15 à Paris (été)
  assert.equal(aujourdhui(new Date("2026-07-14T21:59:00Z")), "2026-07-14");
});

test("date de prestation : date ISO formatée, texte libre conservé, date d'émission par défaut", () => {
  assert.equal(prestationFr("2026-11-07", "2026-11-30"), "07/11/2026");
  assert.equal(prestationFr("novembre 2026", "2026-11-30"), "novembre 2026");
  assert.equal(prestationFr("  ", "2026-11-30"), "30/11/2026");
});

test("jour d'un horodatage de la base au fuseau de Paris", async () => {
  const { jourParis } = await import("./format");
  assert.equal(jourParis("2026-12-14T23:30:00+00:00"), "2026-12-15"); // relance notée à 0 h 30 à Paris
  assert.equal(jourParis("2026-12-15T10:00:00.123456+00:00"), "2026-12-15");
  assert.equal(jourParis("2026-07-14T22:15:00Z"), "2026-07-15");
  assert.equal(jourParis("pas-une-date"), "pas-une-da");
});
