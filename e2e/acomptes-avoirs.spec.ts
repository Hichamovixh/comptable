import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { idDepuisUrl, montant, nouvelleEntreprise, ouvrir, saisirLigne } from "./outils";

/**
 * Acompte de 30 % sur un devis → émission → facture de solde qui déduit l'acompte,
 * puis avoir partiel sur la facture de solde et second avoir au-delà du montant restant (refusé).
 */
test.describe.configure({ mode: "serial" });

const annee = new Date().getFullYear();
const CLIENT = "Client Acomptes E2E";

let contexte: BrowserContext;
let page: Page;
let devisId = "";
let numeroAcompte = "";
let soldeId = "";
let numeroSolde = "";

test.beforeAll(async ({ browser }) => {
  ({ contexte, page } = await nouvelleEntreprise(browser, "e2e-acompte", "Société Acomptes E2E"));
});

test.afterAll(async () => {
  await contexte?.close();
});

test("devis de 1 000 € HT", async () => {
  await ouvrir(page, "/devis/nouveau");
  await page.getByLabel("Client", { exact: true }).selectOption({ label: "+ Nouveau client" });
  await page.getByRole("checkbox", { name: /Particulier/ }).waitFor();
  await page.getByLabel("Nom", { exact: true }).fill(CLIENT);
  await page.getByLabel("Ville", { exact: true }).fill("Nantes");
  await page.getByLabel("Objet").fill("Refonte du site");
  await saisirLigne(page, 1, "Développement du site", "1", "1000");
  await page.getByRole("button", { name: "Créer le devis" }).click();
  await expect(page).toHaveURL(/\/devis\/[0-9a-f-]{36}$/);
  devisId = idDepuisUrl(page);
  await expect(page.getByRole("heading", { name: new RegExp(`Devis DE-${annee}-\\d{4}`) })).toBeVisible();
});

test("facture d'acompte de 30 % émise", async () => {
  await ouvrir(page, `/devis/${devisId}`);
  await expect(page.getByLabel("Acompte (% du devis)")).toHaveValue("30");
  await page.getByRole("button", { name: "Créer la facture d'acompte" }).click();
  await expect(page).toHaveURL(/\/factures\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Facture d'acompte brouillon" })).toBeVisible();
  // 30 % de 1 000 € HT = 300 € HT, 360 € TTC
  await expect(page.getByLabel("Prix unitaire HT, ligne 1", { exact: true })).toHaveValue("300");
  await page.getByRole("button", { name: /Émettre facture d'acompte \(360,00/ }).click();
  const titre = page.getByRole("heading", { name: new RegExp(`Facture d'acompte FA-${annee}-\\d{4}`) });
  await expect(titre).toBeVisible();
  numeroAcompte = ((await titre.textContent()) ?? "").replace("Facture d'acompte", "").trim();
  await expect(page.getByText(montant("360,00 €")).first()).toBeVisible();

  await ouvrir(page, `/devis/${devisId}`);
  await expect(page.getByRole("link", { name: numeroAcompte })).toBeVisible();
  await expect(page.getByText(/Total facturé en acomptes : 300,00\s€ HT sur 1\s000,00\s€ HT/)).toBeVisible();
});

test("facture de solde : l'acompte émis est déduit", async () => {
  await ouvrir(page, `/devis/${devisId}`);
  await page.getByRole("button", { name: "Facture de solde" }).click();
  await expect(page).toHaveURL(/\/factures\/[0-9a-f-]{36}$/);
  soldeId = idDepuisUrl(page);
  await expect(page.getByRole("heading", { name: "Facture brouillon" })).toBeVisible();
  await expect(page.getByLabel("Désignation, ligne 2", { exact: true })).toHaveValue(new RegExp(`Déduction acompte ${numeroAcompte}`));
  await expect(page.getByLabel("Prix unitaire HT, ligne 2", { exact: true })).toHaveValue("-300");
  // 1 000 − 300 = 700 € HT ; TVA 140 € ; 840 € TTC
  await page.getByRole("button", { name: /Émettre facture \(840,00/ }).click();
  const titre = page.getByRole("heading", { name: new RegExp(`Facture FA-${annee}-\\d{4}`) });
  await expect(titre).toBeVisible();
  numeroSolde = ((await titre.textContent()) ?? "").replace("Facture", "").trim();
  expect(numeroSolde).not.toBe(numeroAcompte);
  await expect(page.getByText(montant("840,00 €")).first()).toBeVisible();

  // Le devis est désormais facturé : plus d'acompte possible
  await ouvrir(page, `/devis/${devisId}`);
  await expect(page.getByRole("link", { name: "Voir la facture" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Créer la facture d'acompte" })).toHaveCount(0);

  // Document imprimable : déduction et totaux
  await ouvrir(page, `/imprimer/facture/${soldeId}`);
  await expect(page.getByText(new RegExp(`Déduction acompte ${numeroAcompte}`))).toBeVisible();
  await expect(page.getByText(montant("840,00 €")).first()).toBeVisible();
});

test("avoir partiel sur la facture de solde", async () => {
  await ouvrir(page, `/factures/${soldeId}`);
  await page.getByRole("button", { name: "Créer un avoir" }).click();
  await expect(page.getByRole("heading", { name: "Avoir brouillon" })).toBeVisible();
  // Avoir de 200 € HT : la ligne de 1 000 € ramenée à 500 € (− 300 € de déduction)
  await page.getByLabel("Prix unitaire HT, ligne 1", { exact: true }).fill("500");
  await page.getByRole("button", { name: "Enregistrer le brouillon" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Enregistré" })).toBeVisible();
  await page.getByRole("button", { name: /Émettre avoir \(240,00/ }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`Avoir FA-${annee}-\\d{4}`) })).toBeVisible();
  await expect(page.getByText(montant("240,00 €")).first()).toBeVisible();
});

test("second avoir au-delà du montant restant : refusé", async () => {
  await ouvrir(page, `/factures/${soldeId}`);
  await page.getByRole("button", { name: "Créer un avoir" }).click();
  await expect(page.getByRole("heading", { name: "Avoir brouillon" })).toBeVisible();
  // Reprise intégrale (840 € TTC) alors que 240 € sont déjà crédités sur 840 €
  await page.getByRole("button", { name: /Émettre avoir \(840,00/ }).click();
  await expect(page.getByRole("alert").filter({ hasText: /Avoir supérieur au montant restant/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Avoir brouillon" })).toBeVisible();

  // Le même avoir ramené au solde exact (600 € TTC = 500 € HT) passe
  await page.getByLabel("Prix unitaire HT, ligne 1", { exact: true }).fill("800");
  await page.getByRole("button", { name: "Enregistrer le brouillon" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Enregistré" })).toBeVisible();
  await page.getByRole("button", { name: /Émettre avoir \(600,00/ }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`Avoir FA-${annee}-\\d{4}`) })).toBeVisible();

  // Facture entièrement créditée : plus rien à encaisser, un nouvel avoir est refusé dès sa création
  await ouvrir(page, `/factures/${soldeId}`);
  await expect(page.getByText("Annulée par avoir", { exact: true })).toBeVisible();
  await expect(page.locator(".carte", { hasText: "Reste dû" })).toContainText(montant("0,00 €"));
  await expect(page.getByRole("button", { name: "Enregistrer l'encaissement" })).toHaveCount(0);
  await page.getByRole("button", { name: "Créer un avoir" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /déjà entièrement créditée/ })).toBeVisible();
});
