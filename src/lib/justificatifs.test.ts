import assert from "node:assert/strict";
import { test } from "node:test";
import { cheminJustificatif, TAILLE_MAX_JUSTIFICATIF, verifierJustificatif } from "./justificatifs";

test("type et taille du justificatif", () => {
  assert.equal(verifierJustificatif({ name: "Facture.PDF", size: 1000, type: "application/pdf" }), "pdf");
  assert.equal(verifierJustificatif({ name: "ticket.jpeg", size: 1000, type: "image/jpeg" }), "jpeg");
  assert.equal(verifierJustificatif({ name: "sans-extension", size: 1000, type: "image/png" }), "bin");
  assert.equal(verifierJustificatif({ name: "a.p$h/p", size: 1000, type: "image/png" }), "php");
  assert.throws(() => verifierJustificatif({ name: "a.pdf", size: TAILLE_MAX_JUSTIFICATIF + 1, type: "application/pdf" }), /10 Mo/);
  assert.throws(() => verifierJustificatif({ name: "a.exe", size: 10, type: "application/x-msdownload" }), /PDF ou image/);
  assert.throws(() => verifierJustificatif({ name: "a.pdf", size: 0, type: "application/pdf" }), /vide/);
});

test("chemin : dossier de l'entreprise en premier (RLS du bucket)", () => {
  assert.equal(cheminJustificatif("ent", "pdf", 2026, "id"), "ent/2026/id.pdf");
  assert.match(cheminJustificatif("ent", "png", 2026), /^ent\/2026\/[0-9a-f-]{36}\.png$/);
});
