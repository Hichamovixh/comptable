import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { idDepuisUrl, montant, nouvelleEntreprise, ouvrir, saisirLigne } from "./outils";

/**
 * TVA internationale hors autoliquidation de services : livraison intracommunautaire de biens (ue_biens,
 * art. 262 ter I, Factur-X K / VATEX-EU-IC, pays de livraison) et clients hors UE (hors_ue : export de biens
 * art. 262 I, prestation de services art. 259-1, Factur-X G / VATEX-EU-G).
 */
test.describe.configure({ mode: "serial" });

const annee = new Date().getFullYear();
const ALLEMAND = "Berlin IT GmbH E2E";
const SUISSE = "Geneva Tech SA E2E";

let contexte: BrowserContext;
let page: Page;

test.beforeAll(async ({ browser }) => {
  ({ contexte, page } = await nouvelleEntreprise(browser, "e2e-export", "Société Export E2E"));
});

test.afterAll(async () => {
  await contexte?.close();
});

async function client(nom: string, ville: string, pays: string, regime: string, tva: string): Promise<void> {
  await ouvrir(page, "/clients");
  // Formulaire replié dès qu'un client existe
  const formulaire = page.locator("details", { hasText: "Nouveau client" });
  if (!(await formulaire.evaluate((d) => (d as HTMLDetailsElement).open))) await formulaire.locator("summary").click();
  await page.getByLabel("Nom / raison sociale").fill(nom);
  await page.getByLabel("Ville").fill(ville);
  await page.getByLabel("Pays", { exact: true }).fill(pays);
  if (tva) await page.getByLabel("N° TVA intracom.").fill(tva);
  await page.getByLabel("Régime de TVA (selon le pays)").selectOption(regime);
  await page.getByRole("button", { name: "Ajouter le client" }).click();
  await expect(page.getByRole("link", { name: nom, exact: true })).toBeVisible();
}

async function factureEmise(libelle: string, nature: "services" | "biens", designation: string, prix: string, ttc: RegExp): Promise<string> {
  await ouvrir(page, "/factures/nouvelle");
  // Option « Nom — Ville »
  await page.getByLabel("Client", { exact: true }).selectOption({ label: libelle });
  await page.getByLabel("Nature de l'opération").selectOption(nature);
  // TVA forcée à 0 % : pas de choix de taux
  await expect(page.getByLabel("Taux de TVA, ligne 1")).toHaveCount(0);
  await page.getByLabel("Objet").fill(designation);
  await saisirLigne(page, 1, designation, "2", prix);
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(page).toHaveURL(/\/factures\/[0-9a-f-]{36}$/);
  const id = idDepuisUrl(page);
  await page.getByRole("button", { name: ttc }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`Facture FA-${annee}-\\d{4}`) })).toBeVisible();
  return id;
}

async function xml(id: string): Promise<string> {
  const r = await page.request.get(`/api/facturx/${id}?format=xml`);
  expect(r.status()).toBe(200);
  return r.text();
}

test("clients allemand (livraison intracommunautaire) et suisse (hors UE)", async () => {
  await client(ALLEMAND, "Berlin", "Allemagne", "ue_biens", "DE136695976");
  await client(SUISSE, "Genève", "Suisse", "hors_ue", "");
});

test("livraison intracommunautaire : exonérée (262 ter I), Factur-X K avec pays de livraison", async () => {
  const id = await factureEmise(`${ALLEMAND} — Berlin`, "biens", "Routeur configuré", "450", /Émettre facture \(900,00/);
  await expect(page.getByText(montant("900,00 €")).first()).toBeVisible();

  await ouvrir(page, `/imprimer/facture/${id}`);
  await expect(page.getByText(/Exonération de TVA, article 262 ter I du CGI \(livraison intracommunautaire\)/)).toBeVisible();
  await expect(page.getByText("TVA : DE136695976")).toBeVisible();
  await expect(page.getByText(/TVA 20 %/)).toHaveCount(0);

  const texte = await xml(id);
  expect(texte).toContain("<ram:CategoryCode>K</ram:CategoryCode>");
  expect(texte).toContain("<ram:ExemptionReasonCode>VATEX-EU-IC</ram:ExemptionReasonCode>");
  expect(texte).toContain('<ram:ID schemeID="VA">DE136695976</ram:ID>');
  expect(texte).toMatch(/<ram:ShipToTradeParty>[\s\S]*<ram:CountryID>DE<\/ram:CountryID>/);
  expect(texte).toContain('<ram:TaxTotalAmount currencyID="EUR">0.00</ram:TaxTotalAmount>');
});

test("client hors UE : prestation de services (259-1) puis export de biens (262 I), Factur-X G", async () => {
  const services = await factureEmise(`${SUISSE} — Genève`, "services", "Développement application", "600", /Émettre facture \(1\s200,00/);
  await ouvrir(page, `/imprimer/facture/${services}`);
  await expect(page.getByText(/TVA non applicable, article 259-1 du CGI/)).toBeVisible();
  const xmlServices = await xml(services);
  expect(xmlServices).toContain("<ram:CategoryCode>G</ram:CategoryCode>");
  expect(xmlServices).toContain("<ram:ExemptionReasonCode>VATEX-EU-G</ram:ExemptionReasonCode>");
  expect(xmlServices).toContain('<ram:TaxTotalAmount currencyID="EUR">0.00</ram:TaxTotalAmount>');
  expect(xmlServices).toContain("<ram:CountryID>CH</ram:CountryID>");

  const biens = await factureEmise(`${SUISSE} — Genève`, "biens", "Serveur rack", "1000", /Émettre facture \(2\s000,00/);
  await ouvrir(page, `/imprimer/facture/${biens}`);
  await expect(page.getByText(/Exonération de TVA, article 262 I du CGI \(exportation\)/)).toBeVisible();
  const xmlBiens = await xml(biens);
  expect(xmlBiens).toContain("<ram:CategoryCode>G</ram:CategoryCode>");
  expect(xmlBiens).not.toContain("<ram:CategoryCode>S</ram:CategoryCode>");
});
