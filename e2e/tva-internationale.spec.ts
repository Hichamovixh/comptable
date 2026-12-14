import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { idDepuisUrl, montant, nouvelleEntreprise, ouvrir, saisirLigne } from "./outils";

/** Client belge (prestations de services, autoliquidation) : n° de TVA exigé à l'émission, TVA 0, mention légale. */
test.describe.configure({ mode: "serial" });

const annee = new Date().getFullYear();
const CLIENT = "Client Belge E2E";
const TVA_CLIENT = "BE0123456749";

let contexte: BrowserContext;
let page: Page;
let clientId = "";
let factureId = "";

test.beforeAll(async ({ browser }) => {
  ({ contexte, page } = await nouvelleEntreprise(browser, "e2e-tvaue", "Société TVA UE E2E"));
});

test.afterAll(async () => {
  await contexte?.close();
});

test("client professionnel belge sans n° de TVA : régime proposé d'après le pays", async () => {
  await ouvrir(page, "/clients");
  await page.getByLabel("Nom / raison sociale").fill(CLIENT);
  await page.getByLabel("Ville").fill("Bruxelles");
  await page.getByLabel("Pays", { exact: true }).fill("Belgique");
  await page.getByRole("button", { name: "Ajouter le client" }).click();
  await page.getByRole("link", { name: CLIENT, exact: true }).click();
  await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);
  clientId = idDepuisUrl(page);
  await expect(page.getByLabel("Régime de TVA (selon le pays)")).toHaveValue("ue_services");
});

test("facture en autoliquidation : émission refusée sans n° de TVA du client", async () => {
  await ouvrir(page, `/factures/nouvelle?client=${clientId}`);
  await expect(page.getByText(/prestations de services \(autoliquidation\) : TVA à 0 %/)).toBeVisible();
  // Pas de choix de taux : TVA forcée à 0 %
  await expect(page.getByLabel("Taux de TVA, ligne 1")).toHaveCount(0);
  await page.getByLabel("Objet").fill("Conseil transfrontalier");
  await saisirLigne(page, 1, "Conseil", "2", "500");
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(page).toHaveURL(/\/factures\/[0-9a-f-]{36}$/);
  factureId = idDepuisUrl(page);

  await page.getByRole("button", { name: /Émettre facture \(1\s000,00/ }).click();
  await expect(page.getByRole("alert").filter({ hasText: /numéro de TVA intracommunautaire est obligatoire/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Facture brouillon" })).toBeVisible();
});

test("avec le n° de TVA : facture émise à 0 % avec la mention d'autoliquidation", async () => {
  await ouvrir(page, `/clients/${clientId}`);
  await page.getByLabel("N° TVA intracom.").fill(TVA_CLIENT);
  await page.getByRole("button", { name: "Enregistrer les coordonnées" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Enregistré" })).toBeVisible();

  await ouvrir(page, `/factures/${factureId}`);
  await page.getByRole("button", { name: /Émettre facture \(1\s000,00/ }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`Facture FA-${annee}-\\d{4}`) })).toBeVisible();
  await expect(page.getByText(montant("1 000,00 €")).first()).toBeVisible();

  await ouvrir(page, `/imprimer/facture/${factureId}`);
  await expect(page.getByText(/Autoliquidation : TVA due par le preneur \(article 283-2 du CGI/)).toBeVisible();
  await expect(page.getByText(`TVA : ${TVA_CLIENT}`)).toBeVisible();
  await expect(page.getByText(/TVA 20 %/)).toHaveCount(0);

  // Données Factur-X : catégorie AE, aucune TVA
  const xml = await page.request.get(`/api/facturx/${factureId}?format=xml`);
  expect(xml.status()).toBe(200);
  const texte = await xml.text();
  expect(texte).toContain("<ram:CategoryCode>AE</ram:CategoryCode>");
  expect(texte).toContain("<ram:TaxTotalAmount currencyID=\"EUR\">0.00</ram:TaxTotalAmount>");
});
