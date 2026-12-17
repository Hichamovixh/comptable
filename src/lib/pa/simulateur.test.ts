import assert from "node:assert/strict";
import { test } from "node:test";
import { fichierDemonstration, identifiantDemonstration } from "./demonstration";
import { entetesSignes } from "./signature";
import { SimulateurPA } from "./simulateur";
import { ErreurPA, type DepotFacture } from "./types";

const T0 = new Date("2026-12-15T10:00:00Z");

function horloge() {
  let t = T0.getTime();
  return { lire: () => new Date(t), avancer: (s: number) => { t += s * 1000; } };
}

async function depot(montantTtc: number, siren = "732829320"): Promise<DepotFacture> {
  const pdf = await fichierDemonstration(identifiantDemonstration("2026-12-15", 0, "552032534"), { nom: "Client" });
  return {
    idempotence: "11111111-1111-1111-1111-111111111111", numero: "FA-2026-0001", typeDocument: "380", dateEmission: "2026-12-15",
    montantTtc, emetteur: { siren: "552032534", nom: "HD Conseil" }, destinataire: { siren, adresse: siren, nom: "ACME" },
    fichier: { contenu: pdf.contenu, nom: "FA-2026-0001.pdf", type: "application/pdf" },
  };
}

test("cycle de vie complet et déterministe : déposée → … → approuvée → encaissée", async () => {
  const h = horloge();
  const sim = new SimulateurPA({ horloge: h.lire });
  const d = await depot(1200);
  const r = await sim.deposerFacture(d);
  assert.equal(r.statut, "deposee");
  assert.match(r.identifiant, /^SIM-[0-9a-z]+-A-[0-9a-f]{8}$/);
  assert.deepEqual(await new SimulateurPA({ horloge: h.lire }).deposerFacture(d), r, "même entrée, même instant : même résultat");
  assert.equal((await sim.consulterStatut(r.identifiant)).statut, "deposee");
  h.avancer(61);
  assert.equal((await sim.consulterStatut(r.identifiant)).statut, "emise");
  h.avancer(300);
  const e = await sim.consulterStatut(r.identifiant);
  assert.equal(e.statut, "mise_a_disposition");
  assert.deepEqual(e.historique.map((x) => x.statut), ["deposee", "emise", "recue", "mise_a_disposition"]);
  assert.equal(e.historique[1].le, "2026-12-15T10:01:00.000Z", "horodatage théorique de chaque étape");
  h.avancer(3600);
  assert.equal((await sim.consulterStatut(r.identifiant)).statut, "approuvee");
  const enc = await sim.declarerEncaissement(r.identifiant, { date: "2026-12-20", montant: 1200 });
  assert.equal(enc.statut, "encaissee");
});

test("refus (TTC en ,13 €) et rejet (TTC en ,66 €)", async () => {
  const h = horloge();
  const sim = new SimulateurPA({ horloge: h.lire });
  const refus = await sim.deposerFacture(await depot(100.13));
  const rejet = await sim.deposerFacture(await depot(100.66));
  h.avancer(4000);
  const er = await sim.consulterStatut(refus.identifiant);
  assert.equal(er.statut, "refusee");
  assert.ok(er.message);
  const ex = await sim.consulterStatut(rejet.identifiant);
  assert.equal(ex.statut, "rejetee");
  assert.deepEqual(ex.historique.map((x) => x.statut), ["deposee", "rejetee"]);
  await assert.rejects(sim.declarerEncaissement(rejet.identifiant, { date: "2026-12-20", montant: 1 }), /rejetée/);
});

test("annuaire et dépôts refusés", async () => {
  const sim = new SimulateurPA({ horloge: () => T0 });
  assert.equal(await sim.rechercherDestinataire("999000001"), null);
  assert.equal((await sim.rechercherDestinataire("732 829 320"))?.adresse, "732829320");
  await assert.rejects(sim.rechercherDestinataire("12"), /SIREN invalide/);
  await assert.rejects(sim.deposerFacture(await depot(10, "999000001")), (e: unknown) => e instanceof ErreurPA && e.definitive);
  const sansXml = await depot(10);
  sansXml.fichier.contenu = Buffer.from("%PDF-1.4\n%%EOF\n");
  await assert.rejects(sim.deposerFacture(sansXml), /Fichier refusé/);
  await assert.rejects(sim.consulterStatut("inconnu"), /inconnue/);
});

test("webhook : signature vérifiée puis événement interprété", () => {
  const sim = new SimulateurPA({ secretWebhook: "s3cret", horloge: () => T0 });
  const corps = JSON.stringify({ id: "evt_1", type: "statut", identifiant: "SIM-x", statut: 205, le: "2026-12-15T09:59:00Z" });
  sim.verifierWebhook(corps, new Headers(entetesSignes("s3cret", corps, T0)), T0);
  assert.throws(() => sim.verifierWebhook(corps, new Headers(entetesSignes("autre", corps, T0)), T0), /Signature invalide/);
  assert.deepEqual(sim.interpreterWebhook(corps), { type: "statut", id: "evt_1", identifiant: "SIM-x", statut: "approuvee", le: "2026-12-15T09:59:00.000Z" });
  assert.equal(sim.interpreterWebhook(JSON.stringify({ id: "evt_2", type: "autre" })).type, "ignore");
  assert.throws(() => sim.interpreterWebhook("{"), /illisible/);
  assert.throws(() => sim.interpreterWebhook(JSON.stringify({ type: "statut" })), /identifiant/);
});

test("factures reçues de démonstration : événements puis fichier téléchargeable", async () => {
  const sim = new SimulateurPA({ horloge: () => T0 });
  const evs = sim.evenementsDemonstration("552032534", "2026-12-15");
  assert.equal(evs.length, 3);
  const ev = evs[0];
  assert.equal(ev.type, "facture_recue");
  if (ev.type !== "facture_recue") return;
  const f = await sim.telechargerFactureRecue(ev.identifiant);
  assert.equal(f.type, "application/pdf");
  assert.equal(f.contenu.subarray(0, 5).toString("latin1"), "%PDF-");
  await sim.repondreFactureRecue(ev.identifiant, "approuvee");
  await assert.rejects(sim.repondreFactureRecue(ev.identifiant, "refusee", " "), /Motif/);
  assert.throws(() => sim.evenementsDemonstration("", "2026-12-15"), /SIREN/);
});

test("e-reporting simulé : dépôt puis acceptation, rejet en ,66 €, refus de dépôt", async () => {
  const h = horloge();
  const sim = new SimulateurPA({ horloge: h.lire });
  const base = {
    idempotence: "22222222-2222-2222-2222-222222222222", flux: "transactions" as const, periode: { debut: "2026-11-01", fin: "2026-11-30" }, version: 1,
    declarant: { siren: "552032534", nom: "HD Conseil" }, donnees: { format: "compta-ereporting/1", totaux: { montant_ht: 1200 } } as Record<string, unknown>,
  };
  const r = await sim.deposerEReporting(base);
  assert.equal(r.statut, "deposee");
  assert.match(r.identifiant, /^SIMER-[0-9a-z]+-A-[0-9a-f]{8}$/);
  assert.equal((await sim.consulterEReporting(r.identifiant)).statut, "deposee");
  h.avancer(121);
  const e = await sim.consulterEReporting(r.identifiant);
  assert.equal(e.statut, "acceptee");
  assert.deepEqual(e.historique.map((x) => x.statut), ["deposee", "acceptee"]);
  const x = await sim.deposerEReporting({ ...base, version: 2, donnees: { format: "compta-ereporting/1", totaux: { montant_ht: 100.66 } } });
  h.avancer(121);
  const ex = await sim.consulterEReporting(x.identifiant);
  assert.equal(ex.statut, "rejetee");
  assert.ok(ex.message);
  await assert.rejects(sim.deposerEReporting({ ...base, periode: { debut: "2026-12-01", fin: "2026-12-31" } }), /non terminée/);
  await assert.rejects(sim.deposerEReporting({ ...base, donnees: {} }), /Format/);
  await assert.rejects(sim.deposerEReporting({ ...base, declarant: { siren: "12", nom: "X" } }), /SIREN/);
  await assert.rejects(sim.consulterEReporting("SIM-xyz"), (err: unknown) => err instanceof ErreurPA && err.nature === "introuvable");
});

test("webhook générique : statut d'e-reporting", () => {
  const sim = new SimulateurPA({ horloge: () => T0 });
  assert.deepEqual(sim.interpreterWebhook(JSON.stringify({ id: "e1", type: "statut_ereporting", identifiant: "SIMER-1", statut: "acceptee", le: "2026-12-15T09:00:00Z" })), {
    type: "statut_ereporting", id: "e1", identifiant: "SIMER-1", statut: "acceptee", le: "2026-12-15T09:00:00.000Z",
  });
  assert.throws(() => sim.interpreterWebhook(JSON.stringify({ id: "e2", type: "statut_ereporting", identifiant: "SIMER-1", statut: "approuvee" })), /incomplet/);
});
