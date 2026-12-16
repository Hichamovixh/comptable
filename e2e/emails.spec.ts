import { createHash } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { idDepuisUrl, jourDecale, nouvelleEntreprise, ouvrir, saisirLigne, supabaseAdminTest } from "./outils";

/**
 * Emails (transport « journal », EMAIL_TRANSPORT=journal : enregistrés dans journal_emails au lieu d'être envoyés) :
 * envoi direct d'une facture avec l'exemplaire Factur-X archivé en pièce jointe, PDF du lien public = archive,
 * relance par email, relances automatiques et envoi automatique d'une facture récurrente par la tâche quotidienne.
 */
test.describe.configure({ mode: "serial" });

const annee = new Date().getFullYear();
const suffixe = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
const CLIENT = `Client Emails E2E ${suffixe}`;
const EMAIL_CLIENT = `client-emails-${suffixe}@exemple.com`;

type Journal = { id: string; destinataire: string; sujet: string; texte: string; repondre_a: string | null; pieces: { nom: string; type: string; taille: number; sha256: string }[] };

let contexte: BrowserContext;
let page: Page;
const factures: Record<"relanceEmail" | "relanceAuto" | "directe", { id: string; numero: string }> = {
  relanceEmail: { id: "", numero: "" },
  relanceAuto: { id: "", numero: "" },
  directe: { id: "", numero: "" },
};

const sha256 = (b: Buffer | Uint8Array) => createHash("sha256").update(b).digest("hex");

async function emailsDuClient(): Promise<Journal[]> {
  const { data, error } = await supabaseAdminTest()
    .from("journal_emails")
    .select("id, destinataire, sujet, texte, repondre_a, pieces")
    .eq("destinataire", EMAIL_CLIENT)
    .order("cree_le");
  expect(error).toBeNull();
  return (data ?? []) as Journal[];
}

/** Empreinte de l'exemplaire Factur-X archivé (stockage « factures ») d'une facture. */
async function empreinteArchive(factureId: string): Promise<string> {
  const admin = supabaseAdminTest();
  const { data } = await admin.from("factures").select("facturx_path").eq("id", factureId).single();
  const chemin = (data as { facturx_path: string | null } | null)?.facturx_path;
  expect(chemin, "exemplaire Factur-X archivé").toBeTruthy();
  const { data: fichier, error } = await admin.storage.from("factures").download(String(chemin));
  expect(error).toBeNull();
  return sha256(Buffer.from(await fichier!.arrayBuffer()));
}

async function facture(objet: string, prix: string, emission: string, echeance: string | null): Promise<{ id: string; numero: string }> {
  await ouvrir(page, "/factures/nouvelle");
  await page.getByLabel("Client", { exact: true }).selectOption({ label: CLIENT });
  if (echeance) await page.getByLabel(/^Échéance/).fill(echeance);
  await page.getByLabel("Objet").fill(objet);
  await saisirLigne(page, 1, objet, "1", prix);
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(page).toHaveURL(/\/factures\/[0-9a-f-]{36}$/);
  const id = idDepuisUrl(page);
  await page.getByLabel("Date d'émission").fill(emission);
  await page.getByRole("button", { name: /Émettre facture/ }).click();
  const titre = page.getByRole("heading", { name: /^Facture FA-\d{4}-\d{4}/ });
  await expect(titre).toBeVisible();
  return { id, numero: ((await titre.textContent()) ?? "").replace("Facture", "").trim() };
}

test.beforeAll(async ({ browser }) => {
  ({ contexte, page } = await nouvelleEntreprise(browser, "e2e-emails", "Société Emails E2E"));
});

test.afterAll(async () => {
  await contexte?.close();
});

test("client avec email et trois factures émises (deux échues)", async () => {
  await ouvrir(page, "/clients");
  await page.getByLabel("Nom / raison sociale").fill(CLIENT);
  await page.getByLabel("Email", { exact: true }).fill(EMAIL_CLIENT);
  await page.getByRole("button", { name: "Ajouter le client" }).click();
  await expect(page.getByRole("link", { name: CLIENT, exact: true })).toBeVisible();

  // Chronologie des numéros : les factures les plus anciennes d'abord
  factures.relanceEmail = await facture("Audit relancé par email", "250", jourDecale(-40), jourDecale(-20));
  factures.relanceAuto = await facture("Audit relancé automatiquement", "100", jourDecale(-35), jourDecale(-5));
  factures.directe = await facture("Mission envoyée par email", "500", jourDecale(0), null);
});

test("envoi direct de la facture : email journalisé avec l'exemplaire Factur-X archivé en pièce jointe", async ({ request }) => {
  await ouvrir(page, `/factures/${factures.directe.id}`);
  await page.getByRole("button", { name: /Envoyer/ }).click();
  await expect(page.getByLabel("Destinataire")).toHaveValue(EMAIL_CLIENT);
  await page.getByRole("button", { name: "Envoyer avec le PDF" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Envoyé à ${EMAIL_CLIENT}` })).toBeVisible();

  const emails = (await emailsDuClient()).filter((e) => e.sujet.includes(factures.directe.numero));
  expect(emails).toHaveLength(1);
  const [email] = emails;
  expect(email.sujet).toMatch(new RegExp(`^Facture ${factures.directe.numero} — Société Emails E2E`));
  expect(email.texte).toContain(factures.directe.numero);
  expect(email.pieces).toHaveLength(1);
  expect(email.pieces[0].nom).toMatch(new RegExp(`${factures.directe.numero}.*\\.pdf$`));
  expect(email.pieces[0].type).toBe("application/pdf");
  // Pièce jointe = exemplaire archivé (identique octet pour octet)
  const archive = await empreinteArchive(factures.directe.id);
  expect(email.pieces[0].sha256).toBe(archive);

  // Lien public du message : PDF servi = exemplaire archivé, sans compte
  const lien = email.texte.match(/\/p\/([A-Za-z0-9_-]{20,64})/);
  expect(lien, "lien sécurisé dans le message").toBeTruthy();
  const pdf = await request.get(`/p/${lien![1]}/pdf`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
  expect(sha256(await pdf.body())).toBe(archive);

  // Suivi d'envoi sur la facture
  await ouvrir(page, `/factures/${factures.directe.id}`);
  await expect(page.getByText(new RegExp(`Envoy[ée].*${EMAIL_CLIENT.replace(/[.+]/g, "\\$&")}`)).first()).toBeVisible();
});

test("relance par email depuis la page Relances : confirmation affichée et email journalisé", async () => {
  await ouvrir(page, "/relances");
  const carte = page.locator("div.carte", { has: page.getByRole("link", { name: factures.relanceEmail.numero }) });
  // Retard calculé à la date de Paris (base et application) : exactement 20 jours
  await expect(carte).toContainText("(20 j)");
  await carte.getByRole("button", { name: `Relancer ${CLIENT} pour la facture ${factures.relanceEmail.numero}` }).click();
  const message = page.getByRole("form", { name: "Message de relance" });
  await expect(message.getByLabel("Destinataire")).toHaveValue(EMAIL_CLIENT);
  await message.getByRole("button", { name: "Envoyer", exact: true }).click();
  // La facture quitte « À relancer » ; la confirmation reste affichée en haut de page
  await expect(page.getByRole("status").filter({ hasText: `Relance envoyée à ${EMAIL_CLIENT}` })).toBeVisible();
  await expect(page.getByRole("link", { name: factures.relanceEmail.numero })).toHaveCount(1); // historique seulement

  const emails = (await emailsDuClient()).filter((e) => e.sujet === `Relance : facture ${factures.relanceEmail.numero} impayée`);
  expect(emails).toHaveLength(1);
  expect(emails[0].texte).toContain("Malgré notre précédent rappel");
  expect(emails[0].pieces).toEqual([]);

  await ouvrir(page, "/relances");
  const ligne = page.getByRole("row", { name: new RegExp(factures.relanceEmail.numero) });
  await expect(ligne).toContainText("Relance ferme");
  await expect(ligne).toContainText("Email");
});

test("relances automatiques et facture récurrente en envoi automatique", async () => {
  await ouvrir(page, "/relances");
  await page.getByRole("button", { name: "Activer les relances automatiques" }).click();
  await expect(page.getByText(/Relances automatiques :\s*activées/).first()).toBeVisible();

  const hier = jourDecale(-1);
  await ouvrir(page, "/factures/recurrentes/nouveau");
  await page.getByLabel("Client", { exact: true }).selectOption({ label: CLIENT });
  await page.getByLabel("Nom interne").fill("Abonnement envoyé E2E");
  await page.getByLabel("Fréquence").selectOption("mensuel");
  await page.getByLabel("Jour de facturation (1-28)").fill(String(Math.min(28, Number(hier.slice(8, 10)))));
  await page.getByLabel("Prochaine facture le").fill(hier);
  await page.getByLabel("Objet de la facture").fill("Abonnement — {periode}");
  await saisirLigne(page, 1, "Abonnement {periode}", "1", "80");
  await page.getByRole("checkbox", { name: /L'envoyer automatiquement au client/ }).check();
  await page.getByRole("button", { name: "Créer la facturation récurrente" }).click();
  await expect(page).toHaveURL(/\/factures\/recurrentes\/[0-9a-f-]{36}$/);
});

test("tâche quotidienne : relance automatique et facture récurrente envoyées (journal)", async ({ request }) => {
  const secret = process.env.CRON_SECRET;
  expect(secret, "CRON_SECRET doit être défini pour le test").toBeTruthy();
  const r = await request.get("/api/cron/quotidien", { headers: { Authorization: `Bearer ${secret}` } });
  expect(r.status()).toBe(200);
  const bilan = (await r.json()) as { factures_generees: number; factures_envoyees: number; relances_envoyees: number; erreurs: string[] };
  expect(bilan.erreurs).toEqual([]);
  expect(bilan.factures_envoyees).toBeGreaterThanOrEqual(1);
  expect(bilan.relances_envoyees).toBeGreaterThanOrEqual(1);

  // Relance automatique : palier 1 de la facture échue depuis 5 jours (celle déjà relancée par email n'est pas relancée)
  const emails = await emailsDuClient();
  const rappel = emails.filter((e) => e.sujet === `Rappel : facture ${factures.relanceAuto.numero} arrivée à échéance`);
  expect(rappel).toHaveLength(1);
  expect(rappel[0].texte).toMatch(/\/p\/[A-Za-z0-9_-]{20,}/);
  expect(emails.filter((e) => e.sujet.includes(factures.relanceEmail.numero))).toHaveLength(1);

  // Double exécution : ni relance ni envoi en double
  const r2 = await request.get("/api/cron/quotidien", { headers: { Authorization: `Bearer ${secret}` } });
  expect(r2.status()).toBe(200);
  expect(await emailsDuClient()).toHaveLength(emails.length);

  await ouvrir(page, "/relances");
  await expect(page.getByRole("row", { name: new RegExp(factures.relanceAuto.numero) })).toContainText("Automatique");

  // Facture récurrente générée, émise puis envoyée avec son exemplaire archivé
  await ouvrir(page, "/factures/recurrentes");
  await page.getByRole("link", { name: /Abonnement envoyé E2E/ }).first().click();
  await expect(page.getByText("1 facture(s) générée(s)")).toBeVisible();
  const lien = page.getByRole("link", { name: new RegExp(`^FA-${annee}-\\d{4}$`) });
  await expect(lien).toHaveCount(1);
  const numero = ((await lien.textContent()) ?? "").trim();
  await lien.click();
  await expect(page).toHaveURL(/\/factures\/[0-9a-f-]{36}$/);
  const id = idDepuisUrl(page);
  const envoi = emails.filter((e) => e.sujet.startsWith(`Facture ${numero} — `));
  expect(envoi).toHaveLength(1);
  expect(envoi[0].pieces).toHaveLength(1);
  expect(envoi[0].pieces[0].sha256).toBe(await empreinteArchive(id));
});
