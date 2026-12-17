import assert from "node:assert/strict";
import { test } from "node:test";
import { controlerEntetes, controlerRobots, controlerSante, objetRestreint } from "./verifier-production.mjs";

test("en-têtes de sécurité : complets puis manquants", () => {
  const bons = new Headers({
    "strict-transport-security": "max-age=63072000; includeSubDomains; preload",
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    "permissions-policy": "camera=(), microphone=()",
    "content-security-policy": "default-src 'self'; object-src 'none'; frame-ancestors 'none'",
  });
  assert.ok(controlerEntetes(bons).every((r) => r.ok));
  const mauvais = controlerEntetes(new Headers({ "x-powered-by": "Next.js", "strict-transport-security": "max-age=300" }));
  assert.equal(mauvais.filter((r) => !r.ok).length, 7);
});

test("rapport de santé et robots.txt", () => {
  const ok = { statut: "ok", base: { joignable: true, a_jour: true, version_schema: 22, version_attendue: 22 }, variables: { CRON_SECRET: true }, problemes: [] };
  assert.ok(controlerSante(200, ok).every((r) => r.ok));
  const ko = { ...ok, statut: "erreur", variables: { CRON_SECRET: false }, problemes: ["Variable d'environnement manquante : CRON_SECRET"] };
  assert.equal(controlerSante(503, ko).filter((r) => !r.ok).length, 2);
  assert.equal(controlerSante(500, null)[0].ok, false);
  assert.ok(controlerRobots(200, "User-Agent: *\nDisallow: /api/\nSitemap: https://app.fr/sitemap.xml").every((r) => r.ok));
  assert.equal(controlerRobots(200, "User-Agent: *\nAllow: /").filter((r) => !r.ok).length, 2);
});

test("object-src : 'none' ou origines https explicites (CSP réelle de next.config.ts), jamais de source large", () => {
  assert.equal(objetRestreint("default-src 'self'; object-src 'none'"), true);
  // CSP produite par next.config.ts en production (origine Supabase pour l'aperçu PDF des factures reçues)
  assert.equal(objetRestreint("default-src 'self'; object-src https://abcd.supabase.co; base-uri 'self'"), true);
  const prod = new Headers({
    "strict-transport-security": "max-age=63072000; includeSubDomains; preload",
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    "permissions-policy": "camera=(), microphone=()",
    "content-security-policy": "default-src 'self'; object-src https://abcd.supabase.co; frame-ancestors 'none'",
  });
  assert.ok(controlerEntetes(prod).every((r) => r.ok));
  for (const mauvais of ["default-src 'self'", "object-src *", "object-src https:", "object-src data:", "object-src 'self'", "object-src https://*.supabase.co", "object-src http://x.fr"]) {
    assert.equal(objetRestreint(mauvais), false, mauvais);
  }
});
