import assert from "node:assert/strict";
import { test } from "node:test";
import { etapesDemarrage, mentionsManquantes, progression, type CompteursDemarrage, type EntrepriseDemarrage } from "./demarrage";
import { etatBaseDepuisErreur, etatVariables, rapportSante, VERSION_SCHEMA_ATTENDUE } from "./sante";

const complete: EntrepriseDemarrage = {
  raison_sociale: "HD Conseil",
  forme_juridique: "SASU",
  capital: 1000,
  siren: "552032534",
  rcs_ville: "Paris",
  adresse: "1 rue de la Paix",
  code_postal: "75002",
  ville: "Paris",
  email: "contact@hd.fr",
  tva_intra: "FR40552032534",
  iban: "FR7630006000011234567890189",
  regime_tva: "reel_simplifie",
};
const rien: CompteursDemarrage = {
  clients: 0,
  articles: 0,
  factures_emises: 0,
  operations_bancaires: 0,
  expert_comptable: false,
  reprise_balance: false,
  historique: false,
};

test("mentions légales : société, entreprise individuelle, franchise", () => {
  assert.deepEqual(mentionsManquantes(complete), []);
  assert.deepEqual(mentionsManquantes({ ...complete, rcs_ville: "", capital: 0, tva_intra: "", email: "" }), [
    "ville du RCS",
    "capital social",
    "n° de TVA intracommunautaire",
    "email de contact",
  ]);
  // EI en franchise : ni RCS, ni capital, ni n° de TVA exigés
  assert.deepEqual(mentionsManquantes({ ...complete, forme_juridique: "EI", rcs_ville: "", capital: 0, tva_intra: "", regime_tva: "franchise" }), []);
  assert.deepEqual(mentionsManquantes({ ...complete, adresse: "", siren: "123" }), ["SIREN", "adresse du siège"]);
});

test("étapes calculées depuis les données : nouvelle entreprise puis entreprise prête", () => {
  const debut = etapesDemarrage({ ...complete, iban: "", rcs_ville: "" }, rien);
  assert.deepEqual(debut.map((e) => e.cle), ["parametres", "iban", "logo", "clients", "catalogue", "facture", "banque", "reprise", "expert"]);
  assert.equal(debut.find((e) => e.cle === "parametres")?.fait, false);
  assert.match(debut[0].detail, /ville du RCS/);
  assert.ok(debut.find((e) => e.cle === "clients")?.liens.some((l) => l.href === "/clients/import"));
  assert.deepEqual(progression(debut), { faites: 0, total: 9, termine: false });

  const pret = etapesDemarrage(complete, { ...rien, clients: 3, factures_emises: 1, operations_bancaires: 12 });
  assert.deepEqual(progression(pret), { faites: 5, total: 9, termine: true });
  // Logo : étape facultative, faite dès qu'un logo est enregistré
  assert.equal(debut.find((e) => e.cle === "logo")?.facultative, true);
  assert.equal(etapesDemarrage(complete, { ...rien, logo: true }).find((e) => e.cle === "logo")?.fait, true);
  assert.deepEqual(progression(etapesDemarrage(complete, { ...rien, clients: 3, factures_emises: 1, operations_bancaires: 12, logo: true })), { faites: 6, total: 9, termine: true });
  // Historique déjà présent sans reprise : l'étape de reprise disparaît
  const ancien = etapesDemarrage(complete, { ...rien, historique: true });
  assert.equal(ancien.some((e) => e.cle === "reprise"), false);
  const repris = etapesDemarrage(complete, { ...rien, historique: true, reprise_balance: true, expert_comptable: true });
  assert.equal(repris.find((e) => e.cle === "reprise")?.fait, true);
  assert.equal(repris.find((e) => e.cle === "expert")?.fait, true);
});

test("santé : variables présentes oui / non sans valeur, version du schéma", () => {
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
    NEXT_PUBLIC_SITE_URL: "https://app.fr",
    SUPABASE_SECRET_KEY: "sb_secret_TRES_SECRET",
    CRON_SECRET: "  ",
  };
  assert.deepEqual(etatVariables(env), {
    NEXT_PUBLIC_SUPABASE_URL: true,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: true,
    NEXT_PUBLIC_SITE_URL: true,
    SUPABASE_SECRET_KEY: true,
    CRON_SECRET: false,
  });
  const r = rapportSante(env, { joignable: true, version: VERSION_SCHEMA_ATTENDUE, cause: null });
  assert.equal(r.statut, "erreur");
  assert.deepEqual(r.problemes, ["Variable d'environnement manquante : CRON_SECRET"]);
  assert.ok(!JSON.stringify(r).includes("TRES_SECRET"));
  assert.ok(!JSON.stringify(r).includes("supabase.co"));
  const ok = rapportSante({ ...env, CRON_SECRET: "c" }, { joignable: true, version: VERSION_SCHEMA_ATTENDUE, cause: null });
  assert.equal(ok.statut, "ok");
  assert.equal(ok.base.a_jour, true);
  assert.deepEqual(ok.modules, { stripe: false, emails: false, lecture_justificatifs: false });
  const retard = rapportSante({ ...env, CRON_SECRET: "c" }, { joignable: true, version: 19, cause: null });
  assert.match(retard.problemes[0], /Migrations en retard/);
  const absente = etatBaseDepuisErreur("Could not find the function public.version_schema without parameters", "PGRST202");
  assert.equal(absente.joignable, true);
  assert.match(rapportSante(env, absente).problemes.join(" "), /0022/);
  assert.equal(etatBaseDepuisErreur("TypeError: fetch failed").joignable, false);
  assert.equal(etatBaseDepuisErreur("Invalid API key").cause, "clé refusée (vérifiez NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)");
});
