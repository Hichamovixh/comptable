import assert from "node:assert/strict";
import { test } from "node:test";
import { adresseLocale, choisirTransport, formaterExpediteur } from "./email-transport";

test("Resend par défaut, si la clé et l'expéditeur sont configurés", () => {
  assert.deepEqual(choisirTransport({ RESEND_API_KEY: "re_x", EMAIL_EXPEDITEUR: "Factures <f@mail.exemple.fr>" }), {
    type: "resend",
    cle: "re_x",
    expediteur: "Factures <f@mail.exemple.fr>",
  });
  assert.equal(choisirTransport({ EMAIL_TRANSPORT: "resend", RESEND_API_KEY: "re_x" }).type, "aucun");
  assert.equal(choisirTransport({}).type, "aucun");
});

test("journal : accepté hors production, ou en production sur un site local uniquement", () => {
  assert.equal(choisirTransport({ EMAIL_TRANSPORT: "journal", NODE_ENV: "development" }).type, "journal");
  assert.equal(choisirTransport({ EMAIL_TRANSPORT: "journal", NODE_ENV: "test" }).type, "journal");
  assert.equal(choisirTransport({ EMAIL_TRANSPORT: "journal", NODE_ENV: "production", NEXT_PUBLIC_SITE_URL: "http://localhost:3000" }).type, "journal");
  assert.equal(choisirTransport({ EMAIL_TRANSPORT: " Journal ", NODE_ENV: "production", NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:3000" }).type, "journal");
  // Site public : refus explicite, même si Resend est configuré (jamais de perte silencieuse)
  const refus = choisirTransport({
    EMAIL_TRANSPORT: "journal", NODE_ENV: "production", NEXT_PUBLIC_SITE_URL: "https://compta.exemple.fr",
    RESEND_API_KEY: "re_x", EMAIL_EXPEDITEUR: "f@mail.exemple.fr",
  });
  assert.equal(refus.type, "aucun");
  assert.match(refus.type === "aucun" ? refus.raison : "", /réservé aux tests/);
  assert.equal(choisirTransport({ EMAIL_TRANSPORT: "journal", NODE_ENV: "production" }).type, "aucun");
  assert.equal(choisirTransport({ EMAIL_TRANSPORT: "journal", NODE_ENV: "production", NEXT_PUBLIC_SITE_URL: "https://localhost.exemple.fr" }).type, "aucun");
});

test("valeur inconnue refusée", () => {
  const t = choisirTransport({ EMAIL_TRANSPORT: "smtp", RESEND_API_KEY: "re_x", EMAIL_EXPEDITEUR: "f@x.fr" });
  assert.equal(t.type, "aucun");
});

test("adresse locale et expéditeur", () => {
  assert.equal(adresseLocale("http://localhost:3000"), true);
  assert.equal(adresseLocale("http://[::1]:3000"), true);
  assert.equal(adresseLocale("https://exemple.fr"), false);
  assert.equal(adresseLocale("pas une url"), false);
  assert.equal(adresseLocale(undefined), false);
  assert.equal(formaterExpediteur("Factures <f@mail.exemple.fr>", "HD <Conseil>"), "HD Conseil <f@mail.exemple.fr>");
  assert.equal(formaterExpediteur("f@mail.exemple.fr"), "f@mail.exemple.fr");
  assert.equal(
    formaterExpediteur("Factures <f@mail.exemple.fr>", "Dupont, Martin; x@pirate.fr\r\nBcc: y@z.fr"),
    "Dupont Martin x@pirate.fr Bcc: y@z.fr <f@mail.exemple.fr>",
  );
  assert.equal(formaterExpediteur("Factures <f@mail.exemple.fr>", " ,; "), "Factures <f@mail.exemple.fr>");
});
