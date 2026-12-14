import assert from "node:assert/strict";
import { test } from "node:test";
import { adresseSite } from "./adresse-site";

test("adresse configurée : prioritaire, sans barre finale", () => {
  assert.equal(adresseSite("https://app.exemple.fr/", true), "https://app.exemple.fr");
  assert.equal(adresseSite(" https://exemple.fr/compta// ", true), "https://exemple.fr/compta");
  // les en-têtes du visiteur sont ignorés
  assert.equal(adresseSite("https://app.exemple.fr", false, { hote: "pirate.example", proto: "https" }), "https://app.exemple.fr");
});

test("production : variable obligatoire, jamais les en-têtes", () => {
  assert.throws(() => adresseSite(undefined, true, { hote: "pirate.example", proto: "https" }), /NEXT_PUBLIC_SITE_URL manquante/);
  assert.throws(() => adresseSite("", true), /manquante/);
  assert.throws(() => adresseSite("app.exemple.fr", true), /invalide/);
  assert.throws(() => adresseSite("javascript:alert(1)", true), /http/);
});

test("développement : repli sur les en-têtes", () => {
  assert.equal(adresseSite(undefined, false, { hote: "localhost:3000", proto: null }), "http://localhost:3000");
  assert.equal(adresseSite(undefined, false, { hote: "dev.exemple.fr", proto: null }), "https://dev.exemple.fr");
  assert.equal(adresseSite(undefined, false), "http://localhost:3000");
});
