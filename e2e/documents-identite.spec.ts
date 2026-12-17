import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import sharp from "sharp";
import { idDepuisUrl, montant, nouveauContexte, nouvelleEntreprise, ouvrir, saisirLigne } from "./outils";

/**
 * Documents à l'image de l'entreprise : logo (contrôlé, ré-encodé, stocké par entreprise), couleur d'accent,
 * textes par défaut et conditions de paiement, présents sur la facture imprimable, dans le PDF Factur-X et
 * sur le lien client ; suppression du logo.
 */
test.describe.configure({ mode: "serial" });

const annee = new Date().getFullYear();
const CLIENT = "Client Logo E2E";
const INTRO = "Suite à notre échange, voici la facture de la mission E2E.";
const CONCLUSION = "Merci pour votre confiance (E2E).";

let contexte: BrowserContext;
let page: Page;
let factureId = "";

test.beforeAll(async ({ browser }) => {
  ({ contexte, page } = await nouvelleEntreprise(browser, "e2e-logo", "Studio Logo E2E"));
});

test.afterAll(async () => {
  await contexte?.close();
});

/** Logo de test avec transparence (le serveur doit l'aplatir sur fond blanc). */
async function logoTransparent(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="160"><circle cx="80" cy="80" r="70" fill="#9f1239" fill-opacity="0.6"/><rect x="180" y="50" width="260" height="60" fill="#1e3a8a"/></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/** L'image est réellement chargée (pas seulement présente dans la page). */
async function imageChargee(page: Page, selecteur: string): Promise<void> {
  await expect
    .poll(async () => page.locator(selecteur).first().evaluate((img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
}

test("paramètres : faux PNG refusé, logo envoyé puis affiché", async () => {
  await ouvrir(page, "/parametres");
  const section = page.locator("section#documents");
  await expect(section.getByRole("heading", { name: "Présentation des documents" })).toBeVisible();

  // Un fichier texte nommé « .png » est refusé : le type est contrôlé par le contenu, pas par l'extension
  await section.getByLabel("Logo (PNG ou JPEG, 2 Mo maximum)").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: Buffer.from("<svg onload=alert(1)>") });
  await section.getByRole("button", { name: "Envoyer le logo" }).click();
  await expect(section.getByText(/seuls les fichiers PNG et JPEG/)).toBeVisible();

  await section.getByLabel("Logo (PNG ou JPEG, 2 Mo maximum)").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: await logoTransparent() });
  await section.getByRole("button", { name: "Envoyer le logo" }).click();
  await expect(section.getByRole("button", { name: "Remplacer le logo" })).toBeVisible();
  await expect(section.getByRole("img", { name: "Logo actuel" })).toBeVisible();
  await imageChargee(page, 'img[alt="Logo actuel"]');

  // Fichier servi : PNG ré-encodé, sans transparence
  const r = await page.request.get("/api/logo");
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toBe("image/png");
  const meta = await sharp(await r.body()).metadata();
  expect(meta.hasAlpha).toBe(false);
});

test("paramètres : couleur trop claire refusée, présentation enregistrée", async () => {
  const section = page.locator("section#documents");
  await section.getByRole("radio", { name: "Autre :" }).check();
  await section.getByLabel("Code couleur personnalisé (hexadécimal)").fill("#ffcc00");
  await section.getByRole("button", { name: "Enregistrer la présentation" }).click();
  await expect(section.getByText(/Couleur trop claire/)).toBeVisible();

  await section.getByRole("radio", { name: /^Bordeaux/ }).check();
  await section.getByLabel("Introduction des factures").fill(INTRO);
  await section.getByLabel("Conclusion des factures").fill(CONCLUSION);
  await section.getByLabel("Mode de règlement préféré").selectOption("virement");
  await section.getByLabel("Escompte pour paiement anticipé (%)").fill("2");
  await section.getByLabel("Si paiement sous (jours)").fill("8");
  await section.getByLabel("Pied de page libre").fill("Assurance RC Pro E2E");
  await section.getByRole("button", { name: "Enregistrer la présentation" }).click();
  await expect(section.getByText("Présentation des documents enregistrée")).toBeVisible();
});

test("facture : textes repris par défaut, logo et couleur sur la facture imprimable", async () => {
  await ouvrir(page, "/clients");
  const formulaire = page.locator("details", { hasText: "Nouveau client" });
  if (!(await formulaire.evaluate((d) => (d as HTMLDetailsElement).open))) await formulaire.locator("summary").click();
  await page.getByLabel("Nom / raison sociale").fill(CLIENT);
  await page.getByLabel("Ville").fill("Lyon");
  await page.getByRole("button", { name: "Ajouter le client" }).click();
  await expect(page.getByRole("link", { name: CLIENT, exact: true })).toBeVisible();

  await ouvrir(page, "/factures/nouvelle");
  await page.getByLabel("Client", { exact: true }).selectOption({ label: `${CLIENT} — Lyon` });
  // Textes et conditions par défaut pré-remplis, modifiables sur ce document
  await expect(page.getByLabel("Introduction", { exact: true })).toHaveValue(INTRO);
  await expect(page.getByLabel("Conclusion", { exact: true })).toHaveValue(CONCLUSION);
  await expect(page.getByLabel("Escompte (%)")).toHaveValue("2");
  await page.getByLabel("Objet").fill("Identité visuelle");
  await saisirLigne(page, 1, "Création graphique", "1", "500");
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(page).toHaveURL(/\/factures\/[0-9a-f-]{36}$/);
  factureId = idDepuisUrl(page);
  await page.getByRole("button", { name: /Émettre facture/ }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`Facture FA-${annee}-\\d{4}`) })).toBeVisible();
  await expect(page.getByText(montant("600,00 €")).first()).toBeVisible();

  await ouvrir(page, `/imprimer/facture/${factureId}`);
  await expect(page.locator("img[data-logo-document]")).toBeVisible();
  await imageChargee(page, "img[data-logo-document]");
  await expect(page.getByText(INTRO)).toBeVisible();
  await expect(page.getByText(CONCLUSION)).toBeVisible();
  await expect(page.getByText("Assurance RC Pro E2E")).toBeVisible();
  // Mentions obligatoires toujours présentes, escompte et mode de règlement figés dans la facture
  await expect(page.getByText(/Paiement à 30 jours par virement bancaire\. Escompte de 2 % pour paiement sous 8 jours/)).toBeVisible();
  await expect(page.getByText(/pénalités au taux de/)).toBeVisible();
  // Couleur d'accent appliquée au titre du document (rgb de #9f1239)
  await expect(page.locator("header p.text-2xl")).toHaveCSS("color", "rgb(159, 18, 57)");
});

test("PDF Factur-X : logo embarqué sans transparence, mentions dans le XML", async () => {
  const r = await page.request.get(`/api/facturx/${factureId}?dl=1`);
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toContain("application/pdf");
  const brut = (await r.body()).toString("latin1");
  expect(brut).toMatch(/\/Subtype\s*\/Image/);
  expect(brut).not.toMatch(/\/SMask/);
  expect(brut).toContain("factur-x.xml");
  const xml = await (await page.request.get(`/api/facturx/${factureId}?format=xml`)).text();
  expect(xml).toContain("Escompte de 2 % pour paiement sous 8 jours");
  expect(xml).toContain("Paiement à 30 jours par virement bancaire");
});

test("lien client : logo servi après validation du jeton, couleur appliquée", async ({ browser }) => {
  await ouvrir(page, `/factures/${factureId}`);
  await page.getByRole("button", { name: /Envoyer/ }).click();
  const champLien = page.getByLabel(/^Lien sécurisé/);
  await expect(champLien).toHaveValue(/\/p\/[A-Za-z0-9_-]+$/);
  const lien = await champLien.inputValue();

  const { contexte: anonyme, page: visiteur } = await nouveauContexte(browser);
  try {
    await ouvrir(visiteur, lien);
    await expect(visiteur.getByText(INTRO)).toBeVisible();
    await imageChargee(visiteur, "img[data-logo-document]");
    const logo = await visiteur.request.get(`${lien}/logo`);
    expect(logo.status()).toBe(200);
    expect(logo.headers()["content-type"]).toBe("image/png");
    // Jeton inconnu : rien
    expect((await visiteur.request.get("/p/jeton-inexistant-0123456789abcdef/logo")).status()).toBe(404);
    // Le logo de l'application n'est pas accessible sans compte
    const prive = await visiteur.request.get("/api/logo", { maxRedirects: 0 });
    expect(prive.status()).not.toBe(200);
  } finally {
    await anonyme.close();
  }
});

test("suppression du logo : retiré des paramètres et des documents imprimables", async () => {
  await ouvrir(page, "/parametres");
  const section = page.locator("section#documents");
  await section.getByRole("button", { name: "Supprimer le logo" }).click();
  await expect(section.getByText("Aucun logo")).toBeVisible();
  expect((await page.request.get("/api/logo")).status()).toBe(404);
  await ouvrir(page, `/imprimer/facture/${factureId}`);
  await expect(page.locator("img[data-logo-document]")).toHaveCount(0);
  await expect(page.getByText(INTRO)).toBeVisible();
});
