import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { idDepuisUrl, jourDecale, montant, nouvelleEntreprise, ouvrir, saisirLigne } from "./outils";

/**
 * Relances : facture émise avec une échéance dépassée de 20 jours → palier « Relance ferme »,
 * relance notée par téléphone / courrier ; factures récurrentes : modèle mensuel dû hier →
 * tâche quotidienne (CRON_SECRET) → facture générée et émise automatiquement.
 */
test.describe.configure({ mode: "serial" });

const annee = new Date().getFullYear();
const CLIENT = `Client Relances E2E ${Date.now().toString(36)}`;

let contexte: BrowserContext;
let page: Page;
let factureEchue = "";
let numeroEchue = "";
let modeleId = "";

test.beforeAll(async ({ browser }) => {
  ({ contexte, page } = await nouvelleEntreprise(browser, "e2e-relance", "Société Relances E2E"));
});

test.afterAll(async () => {
  await contexte?.close();
});

test("client créé depuis la page Clients", async () => {
  await ouvrir(page, "/clients");
  await page.getByLabel("Nom / raison sociale").fill(CLIENT);
  await page.getByLabel("Email", { exact: true }).fill("compta-client-relance@exemple.com");
  await page.getByRole("button", { name: "Ajouter le client" }).click();
  await expect(page.getByRole("link", { name: CLIENT, exact: true })).toBeVisible();
});

test("facture émise il y a 40 jours, échue depuis 20 jours", async () => {
  await ouvrir(page, "/factures/nouvelle");
  await page.getByLabel("Client", { exact: true }).selectOption({ label: CLIENT });
  await page.getByLabel(/^Échéance/).fill(jourDecale(-20));
  await page.getByLabel("Objet").fill("Mission impayée");
  await saisirLigne(page, 1, "Audit", "1", "250");
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(page).toHaveURL(/\/factures\/[0-9a-f-]{36}$/);
  factureEchue = idDepuisUrl(page);

  await page.getByLabel("Date d'émission").fill(jourDecale(-40));
  await page.getByRole("button", { name: /Émettre facture \(300,00/ }).click();
  const titre = page.getByRole("heading", { name: new RegExp(`Facture FA-\\d{4}-\\d{4}`) });
  await expect(titre).toBeVisible();
  numeroEchue = ((await titre.textContent()) ?? "").replace("Facture", "").trim();
  await expect(page.getByText("En retard", { exact: true })).toBeVisible();
  await expect(page.getByText(/Échue depuis le .* \(20 j\)/)).toBeVisible();
});

test("page Relances : facture au palier « Relance ferme », relance par téléphone enregistrée", async () => {
  await ouvrir(page, "/relances");
  const carte = page.locator("div.carte", { has: page.getByRole("link", { name: numeroEchue }) });
  await expect(carte).toBeVisible();
  await expect(carte).toContainText(CLIENT);
  await expect(carte).toContainText(montant("300,00 €"));
  // Retard calculé à la date de Paris, en base comme dans l'application (plus d'écart autour de minuit)
  await expect(carte).toContainText("(20 j)");
  await expect(carte.getByText("Relance ferme", { exact: true })).toBeVisible();

  await carte.getByRole("button", { name: `Relancer ${CLIENT} pour la facture ${numeroEchue}` }).click();
  const message = page.getByRole("form", { name: "Message de relance" });
  await expect(message.getByLabel("Destinataire")).toHaveValue("compta-client-relance@exemple.com");
  await expect(message.getByLabel("Texte de la relance")).toHaveValue(new RegExp(numeroEchue));
  await message.getByRole("button", { name: "Relancé par téléphone / courrier" }).click();
  // Confirmation affichée même si la facture quitte la liste
  await expect(page.getByRole("status").filter({ hasText: "Relance par téléphone / courrier enregistrée" })).toBeVisible();
  // Page revalidée : la facture quitte « À relancer » (palier fait) et rejoint l'historique
  await expect(page.getByRole("heading", { name: "À relancer (0)" })).toBeVisible();

  await ouvrir(page, "/relances");
  await expect(page.getByRole("heading", { name: "À relancer (0)" })).toBeVisible();
  const ligne = page.getByRole("row", { name: new RegExp(numeroEchue) });
  await expect(ligne).toContainText("Relance ferme");
  await expect(ligne).toContainText("Téléphone / courrier");

  await ouvrir(page, `/factures/${factureEchue}`);
  await expect(page.getByText(/Dernière relance : \d{2}\/\d{2}\/\d{4}/)).toBeVisible();
});

test("facture échue annulée par avoir : plus à relancer", async () => {
  await ouvrir(page, "/factures/nouvelle");
  await page.getByLabel("Client", { exact: true }).selectOption({ label: CLIENT });
  await page.getByLabel(/^Échéance/).fill(jourDecale(-20));
  await page.getByLabel("Objet").fill("Mission annulée");
  await saisirLigne(page, 1, "Audit annulé", "1", "50");
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(page).toHaveURL(/\/factures\/[0-9a-f-]{36}$/);
  const id = idDepuisUrl(page);
  await page.getByLabel("Date d'émission").fill(jourDecale(-40));
  await page.getByRole("button", { name: /Émettre facture \(60,00/ }).click();
  const titre = page.getByRole("heading", { name: /Facture FA-\d{4}-\d{4}/ });
  await expect(titre).toBeVisible();
  const numero = ((await titre.textContent()) ?? "").replace("Facture", "").trim();

  await ouvrir(page, "/relances");
  await expect(page.getByRole("link", { name: numero })).toBeVisible();

  await ouvrir(page, `/factures/${id}`);
  await page.getByRole("button", { name: "Créer un avoir" }).click();
  await page.getByRole("button", { name: /Émettre avoir \(60,00/ }).click();
  await expect(page.getByRole("heading", { name: /^Avoir FA-/ })).toBeVisible();

  // Créance soldée par l'avoir : ni relance (manuelle ou automatique), ni retard
  await ouvrir(page, "/relances");
  await expect(page.getByRole("link", { name: numero })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "À relancer (0)" })).toBeVisible();
  await ouvrir(page, "/factures?filtre=retard");
  await expect(page.getByRole("link", { name: numero })).toHaveCount(0);
});

test("modèle mensuel dont la prochaine facture était due hier", async () => {
  const hier = jourDecale(-1);
  await ouvrir(page, "/factures/recurrentes/nouveau");
  await page.getByLabel("Client", { exact: true }).selectOption({ label: CLIENT });
  await page.getByLabel("Nom interne").fill("Maintenance mensuelle E2E");
  await page.getByLabel("Fréquence").selectOption("mensuel");
  await page.getByLabel("Jour de facturation (1-28)").fill(String(Math.min(28, Number(hier.slice(8, 10)))));
  await page.getByLabel("Prochaine facture le").fill(hier);
  await page.getByLabel("Objet de la facture").fill("Maintenance — {periode}");
  await saisirLigne(page, 1, "Forfait maintenance {periode}", "1", "100");
  await expect(page.getByRole("checkbox", { name: /Émettre la facture automatiquement/ })).toBeChecked();
  await page.getByRole("button", { name: "Créer la facturation récurrente" }).click();
  await expect(page).toHaveURL(/\/factures\/recurrentes\/[0-9a-f-]{36}$/);
  modeleId = idDepuisUrl(page);
  await expect(page.getByText("0 facture(s) générée(s)")).toBeVisible();
});

test("tâche quotidienne : facture récurrente générée et émise", async ({ request }) => {
  const secret = process.env.CRON_SECRET;
  expect(secret, "CRON_SECRET doit être défini pour le test").toBeTruthy();
  const r = await request.get("/api/cron/quotidien", { headers: { Authorization: `Bearer ${secret}` } });
  expect(r.status()).toBe(200);
  const bilan = (await r.json()) as { factures_generees: number; erreurs: string[] };
  expect(bilan.erreurs).toEqual([]);
  expect(bilan.factures_generees).toBeGreaterThanOrEqual(1);

  // Double exécution : aucun doublon
  const r2 = await request.get("/api/cron/quotidien", { headers: { Authorization: `Bearer ${secret}` } });
  expect(r2.status()).toBe(200);

  await ouvrir(page, `/factures/recurrentes/${modeleId}`);
  await expect(page.getByText("1 facture(s) générée(s)")).toBeVisible();
  await expect(page.getByText(/Dernière émission automatique impossible/)).toHaveCount(0);
  const lien = page.getByRole("link", { name: new RegExp(`^FA-${annee}-\\d{4}$`) });
  await expect(lien).toHaveCount(1);
  await lien.click();
  await expect(page).toHaveURL(/\/factures\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: new RegExp(`Facture FA-${annee}-\\d{4}`) })).toBeVisible();
  await expect(page.getByText(montant("120,00 €")).first()).toBeVisible();
  const id = idDepuisUrl(page);

  // {periode} remplacé (« décembre 2026 »…) dans l'objet et les lignes
  await ouvrir(page, `/imprimer/facture/${id}`);
  await expect(page.getByText(/Forfait maintenance (janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre) \d{4}/)).toBeVisible();
  await expect(page.getByText("{periode}")).toHaveCount(0);
});
