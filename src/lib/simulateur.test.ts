import assert from "node:assert/strict";
import { test } from "node:test";
import { HYPOTHESES_2026, impotSocietes, meilleureRepartition, simuler } from "./simulateur";

const h = HYPOTHESES_2026;

test("IS PME", () => {
  assert.equal(impotSocietes(40000, true), 6000);
  assert.equal(impotSocietes(52500, true), 6375 + 2500);
  assert.equal(impotSocietes(10000, false), 2500);
  assert.equal(impotSocietes(-5, true), 0);
});

test("100 % dividendes : IS puis PFU 31,4 %", () => {
  const r = simuler(50000, 0, h);
  assert.equal(r.impotSocietes, 8250);
  assert.equal(r.dividendesBruts, 41750);
  assert.equal(r.netDividendes, 28640.5);
  assert.equal(r.netSalaire, 0);
  assert.equal(r.enPoche, 28640.5);
});

test("100 % salaire : pas d'IS, cotisations sur le brut", () => {
  const r = simuler(50000, 50000, h);
  assert.equal(r.impotSocietes, 0);
  assert.equal(r.dividendesBruts, 0);
  assert.equal(r.brut, 35211.27);
  assert.equal(r.netSalaire, 27464.79);
  // conservation : tout le bénéfice est soit en poche, soit prélevé
  assert.ok(Math.abs(r.enPoche + r.prelevementsTotaux - 50000) < 0.05);
});

test("conservation et part non distribuée", () => {
  const r = simuler(80000, 20000, { ...h, partDistribuee: 0.5 });
  assert.ok(Math.abs(r.enPoche + r.prelevementsTotaux + r.resteEnSociete - 80000) < 0.05);
  assert.ok(r.resteEnSociete > 0);
});

test("optimum cohérent et salaire plafonné au bénéfice", () => {
  const best = meilleureRepartition(60000, h);
  for (const k of [0, 25, 50, 75, 100]) assert.ok(best.enPoche >= simuler(60000, 60000 * k / 100, h).enPoche - 0.01);
  assert.equal(simuler(10000, 999999, h).coutSalaire, 10000);
});
