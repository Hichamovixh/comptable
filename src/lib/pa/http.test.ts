import assert from "node:assert/strict";
import { test } from "node:test";
import { FournisseurHttp, traduireStatutHttp } from "./http";
import { correspondanceStatuts, interpreterWebhookPartenaire } from "./partenaire";
import { ErreurPA } from "./types";

type Appel = { url: string; init: RequestInit };

function client(reponses: (Response | Error)[], journal: string[] = []) {
  const appels: Appel[] = [];
  const fetchFactice = (async (url: string | URL | Request, init?: RequestInit) => {
    appels.push({ url: String(url), init: init ?? {} });
    const r = reponses.shift();
    if (!r) throw new Error("plus de réponse");
    if (r instanceof Error) throw r;
    return r;
  }) as typeof fetch;
  const c = new FournisseurHttp({
    nom: "partenaire", libelle: "Partenaire", urlApi: "https://api.exemple.test/v1", cleApi: "cle-tres-secrete", secretWebhook: "s",
    fetch: fetchFactice, journal: (l) => journal.push(l), attente: async () => {}, horloge: () => new Date("2026-12-15T10:00:00Z"),
  });
  return { c, appels };
}

const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });

test("configuration refusée : URL non https, clé absente, nom invalide", () => {
  const base = { nom: "p", libelle: "P", urlApi: "https://x.test", cleApi: "k", secretWebhook: "" };
  assert.throws(() => new FournisseurHttp({ ...base, nom: "P A" }), /PA_FOURNISSEUR/);
  assert.throws(() => new FournisseurHttp({ ...base, nom: "pa", urlApi: "http://x.test" }), /https/);
  assert.throws(() => new FournisseurHttp({ ...base, nom: "pa", cleApi: "" }), /PA_API_KEY/);
  assert.throws(() => new FournisseurHttp({ ...base, nom: "pa", urlApi: "pas une url" }), /PA_API_URL/);
});

test("statut : requête authentifiée, réponse traduite, aucun secret journalisé", async () => {
  const journal: string[] = [];
  const { c, appels } = client([json({ status: "APPROVED", date: "2026-12-15T09:00:00Z", history: [{ status: 200, date: "2026-12-14T09:00:00Z" }, { status: "APPROVED", date: "2026-12-15T09:00:00Z" }] })], journal);
  const e = await c.consulterStatut("INV-42");
  assert.equal(appels[0].url, "https://api.exemple.test/v1/invoices/INV-42/status");
  assert.equal((appels[0].init.headers as Record<string, string>).Authorization, "Bearer cle-tres-secrete");
  assert.equal(e.statut, "approuvee");
  assert.deepEqual(e.historique.map((h) => h.statut), ["deposee", "approuvee"]);
  assert.ok(journal.length > 0 && journal.every((l) => !l.includes("cle-tres-secrete")));
});

test("annuaire : 404 = absent ; identifiant dangereux refusé avant tout appel", async () => {
  const { c } = client([new Response("", { status: 404 }), json({ siren: "732829320", name: "ACME", electronicAddress: "732829320" })]);
  assert.equal(await c.rechercherDestinataire("999000001"), null);
  assert.equal((await c.rechercherDestinataire("732829320"))?.nom, "ACME");
  await assert.rejects(c.consulterStatut("../admin"), /invalide/);
});

test("erreurs : nouvel essai sur 503 puis succès ; 422 définitive sans nouvel essai ; délai dépassé", async () => {
  const a = client([new Response("", { status: 503 }), json({ id: "INV-1", status: "DEPOSITED" })]);
  const r = await a.c.consulterStatut("INV-1").catch(() => null);
  assert.equal(r?.statut, "deposee");
  assert.equal(a.appels.length, 2);

  const b = client([json({ message: "Numéro de facture en double" }, 422)]);
  await assert.rejects(b.c.consulterStatut("INV-1"), (e: unknown) => e instanceof ErreurPA && e.definitive && /en double/.test(e.message));
  assert.equal(b.appels.length, 1);

  const timeout = new Error("délai");
  timeout.name = "TimeoutError";
  const d = client([timeout, timeout]);
  await assert.rejects(d.c.consulterStatut("INV-1"), (e: unknown) => e instanceof ErreurPA && e.nature === "delai" && !e.definitive);

  const k = client([new Response("", { status: 401 }), new Response("", { status: 401 })]);
  await assert.rejects(k.c.consulterStatut("INV-1"), /clé API/);
  assert.equal(k.appels.length, 1, "pas de nouvel essai sur une clé refusée");
});

test("traduction des statuts HTTP", () => {
  assert.equal(traduireStatutHttp(429, null).nature, "limite");
  assert.equal(traduireStatutHttp(500, null).definitive, false);
  assert.equal(traduireStatutHttp(409, "déjà déposée").message, "Conflit signalé par la plateforme : déjà déposée");
});

test("mapping partenaire : statuts et webhooks", () => {
  assert.equal(correspondanceStatuts("REFUSED"), "refusee");
  assert.equal(correspondanceStatuts(212), "encaissee");
  assert.equal(correspondanceStatuts("inconnu"), null);
  const ev = interpreterWebhookPartenaire(JSON.stringify({ id: "e1", type: "invoice.received", data: { invoiceId: "R1", recipient: "552032534", file: { base64: Buffer.from("<x/>").toString("base64"), type: "application/xml", name: "f.xml" } } }), new Date());
  assert.equal(ev.type, "facture_recue");
  if (ev.type === "facture_recue") assert.equal(ev.fichier?.contenu.toString(), "<x/>");
});
