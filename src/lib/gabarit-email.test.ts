import { test } from "node:test";
import assert from "node:assert/strict";
import { habillerEmail } from "./gabarit-email";
import { MARQUE } from "./marque";

const corps = "Bonjour,\n\nVeuillez trouver notre facture FA-2026-0010.\nLien : https://exemple.fr/p/abc123.\n\nBien cordialement,\nStudio <Lumen> & Cie";

test("le texte d'origine est conservé et suivi d'un pied", () => {
  const e = habillerEmail({ texte: corps, nomExpediteur: "Studio Lumen", repondreA: "contact@studio.fr", site: "https://app.exemple.fr/" });
  assert.ok(e.texte.startsWith(corps));
  assert.match(e.texte, /\n--\nMessage envoyé par Studio Lumen avec .+ \(https:\/\/app\.exemple\.fr\)\./);
  assert.match(e.texte, /répondez simplement à cet email/);
});

test("HTML : contenu échappé, liens cliquables sans la ponctuation finale, marque dans le pied", () => {
  const { html } = habillerEmail({ texte: corps, nomExpediteur: "Studio Lumen" });
  assert.ok(html.includes("Studio &lt;Lumen&gt; &amp; Cie"));
  assert.ok(!html.includes("<Lumen>"));
  assert.ok(html.includes('<a href="https://exemple.fr/p/abc123" '));
  assert.ok(html.includes(">https://exemple.fr/p/abc123</a>."));
  assert.ok(html.includes(MARQUE.nom));
  assert.equal((html.match(/<p /g) ?? []).length, 3);
});

test("sans expéditeur : en-tête au nom du service, pas de mention de réponse", () => {
  const e = habillerEmail({ texte: "Bonjour" });
  assert.ok(e.html.includes(`>${MARQUE.nom}</td>`));
  assert.ok(!e.texte.includes("répondez"));
});

test("un éditeur encore à compléter n'apparaît jamais dans un email", () => {
  const { html } = habillerEmail({ texte: "x", nomExpediteur: "A" });
  assert.ok(!html.includes("À COMPLÉTER"));
});
