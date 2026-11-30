import assert from "node:assert/strict";
import { test } from "node:test";
import { abonnementValide, finDePeriode, planDepuisPrix, statutDepuisStripe } from "./abonnement";

const now = new Date("2026-11-30T12:00:00Z");

test("validité", () => {
  assert.equal(abonnementValide({ abonnement_statut: "essai", essai_fin: "2026-11-30", abonnement_fin: null }, now), true);
  assert.equal(abonnementValide({ abonnement_statut: "essai", essai_fin: "2026-11-29", abonnement_fin: null }, now), false);
  assert.equal(abonnementValide({ abonnement_statut: "actif", essai_fin: "2000-01-01", abonnement_fin: null }, now), true);
  assert.equal(abonnementValide({ abonnement_statut: "impaye", essai_fin: "2000-01-01", abonnement_fin: "2026-11-20T00:00:00Z" }, now), true);
  assert.equal(abonnementValide({ abonnement_statut: "impaye", essai_fin: "2000-01-01", abonnement_fin: "2026-11-01T00:00:00Z" }, now), false);
  assert.equal(abonnementValide({ abonnement_statut: "annule", essai_fin: "2099-01-01", abonnement_fin: null }, now), false);
});

test("statuts Stripe", () => {
  assert.equal(statutDepuisStripe("active"), "actif");
  assert.equal(statutDepuisStripe("trialing"), "actif");
  assert.equal(statutDepuisStripe("past_due"), "impaye");
  assert.equal(statutDepuisStripe("canceled"), "annule");
  assert.equal(statutDepuisStripe("incomplete_expired"), "annule");
});

test("plan et fin de période", () => {
  assert.equal(planDepuisPrix("price_b", { solo: "price_a", pro: "price_b" }), "pro");
  assert.equal(planDepuisPrix("price_z", { solo: "price_a", pro: undefined }), null);
  assert.equal(finDePeriode({ status: "active", items: { data: [{ current_period_end: 1800000000 }] } })?.getTime(), 1800000000000);
  assert.equal(finDePeriode({ status: "active", current_period_end: 1700000000 })?.getTime(), 1700000000000);
  assert.equal(finDePeriode({ status: "active" }), null);
});
