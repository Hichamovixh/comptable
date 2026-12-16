import assert from "node:assert/strict";
import { test } from "node:test";
import { entetesSignes, signerCorps, verifierSignature } from "./signature";
import { ErreurPA } from "./types";

const SECRET = "secret-de-test-tres-long";
const CORPS = '{"id":"evt_1","type":"statut"}';
const T0 = new Date("2026-12-15T10:00:00Z");

function verifier(entetes: Record<string, string>, maintenant = T0, corps = CORPS, secret = SECRET) {
  verifierSignature({ secret, corps, horodatage: entetes["x-pa-horodatage"] ?? null, signature: entetes["x-pa-signature"] ?? null, maintenant });
}

test("signature valide acceptée (préfixe sha256=, plusieurs signatures pour la rotation)", () => {
  const e = entetesSignes(SECRET, CORPS, T0);
  verifier(e);
  const t = Math.floor(T0.getTime() / 1000);
  verifier({ "x-pa-horodatage": String(t), "x-pa-signature": `sha256=${"0".repeat(64)}, v1=${signerCorps(SECRET, t, CORPS)}` });
});

test("refus : corps modifié, mauvais secret, signature absente ou mal formée", () => {
  const e = entetesSignes(SECRET, CORPS, T0);
  assert.throws(() => verifier(e, T0, CORPS + " "), (x: unknown) => x instanceof ErreurPA && x.nature === "signature");
  assert.throws(() => verifier(e, T0, CORPS, "autre-secret"), /Signature invalide/);
  assert.throws(() => verifier({ "x-pa-horodatage": e["x-pa-horodatage"] }), /absente/);
  assert.throws(() => verifier({ ...e, "x-pa-signature": "sha256=abc" }), /Signature invalide/);
  assert.throws(() => verifier({ ...e, "x-pa-horodatage": "demain" }), /Horodatage invalide/);
});

test("anti-rejeu : horodatage au-delà de 5 minutes refusé, dans le délai accepté", () => {
  const e = entetesSignes(SECRET, CORPS, T0);
  verifier(e, new Date(T0.getTime() + 299_000));
  assert.throws(() => verifier(e, new Date(T0.getTime() + 301_000)), /rejeu/);
  assert.throws(() => verifier(e, new Date(T0.getTime() - 301_000)), /rejeu/);
});

test("secret non configuré : toujours refusé", () => {
  assert.throws(() => verifier(entetesSignes(SECRET, CORPS, T0), T0, CORPS, ""), (x: unknown) => x instanceof ErreurPA && x.nature === "configuration");
});
