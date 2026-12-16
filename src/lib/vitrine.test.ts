import { test } from "node:test";
import assert from "node:assert/strict";
import { donneesStructurees, jsonLd, prix, prixTTC, urlAbsolue, urlSite } from "./vitrine";
import { OFFRES } from "./marque";

test("urlSite : variable valide, barre finale retirée, repli sur localhost", () => {
  assert.equal(urlSite("https://app.exemple.fr/").origin, "https://app.exemple.fr");
  assert.equal(urlSite(undefined).href, "http://localhost:3000/");
  assert.equal(urlSite("pas une url").href, "http://localhost:3000/");
  assert.equal(urlSite("ftp://exemple.fr").href, "http://localhost:3000/");
});

test("urlAbsolue : racine et chemins", () => {
  const base = new URL("https://exemple.fr");
  assert.equal(urlAbsolue("/", base), "https://exemple.fr/");
  assert.equal(urlAbsolue("/tarifs", base), "https://exemple.fr/tarifs");
  assert.equal(urlAbsolue("legal/cgu", base), "https://exemple.fr/legal/cgu");
});

test("prix : sans décimales inutiles, TTC à 20 %", () => {
  assert.equal(prix(12).replace(/\s/g, " "), "12 €");
  assert.equal(prixTTC(12), 14.4);
  assert.equal(prix(prixTTC(12)).replace(/\s/g, " "), "14,40 €");
});

test("données structurées : une offre par formule, aucune note ni avis", () => {
  const d = donneesStructurees(new URL("https://exemple.fr"));
  assert.equal(d["@type"], "SoftwareApplication");
  assert.equal(d.offers.length, OFFRES.length);
  const texte = JSON.stringify(d);
  assert.ok(!texte.includes("aggregateRating"));
  assert.ok(!texte.includes("review"));
});

test("jsonLd : aucun chevron brut", () => {
  assert.ok(!jsonLd({ a: "</script><script>" }).includes("<"));
});
