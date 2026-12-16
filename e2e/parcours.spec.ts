import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { accepterConfirmations, connecter, creerEntreprise, emailUnique, inscrire, montant, ouvrir } from "./outils";

/**
 * Parcours complet d'une entreprise sur une vraie pile Supabase :
 * inscription → entreprise → paramètres → devis (nouveau client) → acceptation en ligne → facture →
 * émission → Factur-X → encaissement → dépense → relevé bancaire et rapprochement → FEC,
 * puis isolement entre deux comptes et tâche quotidienne.
 */
test.describe.configure({ mode: "serial" });

const annee = new Date().getFullYear();
const emailA = emailUnique("e2e-a");
const emailB = emailUnique("e2e-b");
const CLIENT = "Client E2E Conseil";
const FOURNISSEUR = "Fournitures E2E";

let contexteA: BrowserContext;
let pageA: Page;
let devisId = "";
let lienPublic = "";
let factureId = "";
let numeroFacture = "";

async function nouveauContexte(browser: Browser): Promise<{ contexte: BrowserContext; page: Page }> {
  const contexte = await browser.newContext();
  const page = await contexte.newPage();
  accepterConfirmations(page);
  return { contexte, page };
}

test.beforeAll(async ({ browser }) => {
  ({ contexte: contexteA, page: pageA } = await nouveauContexte(browser));
});

test.afterAll(async () => {
  await contexteA?.close();
});

test("inscription et création de l'entreprise", async () => {
  await inscrire(pageA, emailA);
  await creerEntreprise(pageA, "552032534", "Société E2E A");
});

test("complétion des paramètres de la société", async () => {
  const page = pageA;
  await ouvrir(page, "/parametres");
  await page.getByLabel("Capital social (€)").fill("1000");
  await page.getByLabel("RCS (ville du greffe)").fill("Paris");
  await page.getByLabel("Email", { exact: true }).fill("contact@societe-e2e.fr");
  await page.getByLabel("IBAN").fill("FR76 3000 6000 0112 3456 7890 189");
  await page.getByLabel("BIC").fill("AGRIFRPP");
  await page.getByLabel("Régime de TVA").selectOption("reel_simplifie");
  await page.getByRole("button", { name: "Enregistrer les paramètres", exact: true }).click();
  await expect(page.getByText("Enregistré", { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByLabel("IBAN")).toHaveValue("FR7630006000011234567890189");
});

test("devis avec nouveau client créé depuis le devis", async () => {
  const page = pageA;
  await ouvrir(page, "/devis/nouveau");
  await page.getByLabel("Client", { exact: true }).selectOption({ label: "+ Nouveau client" });
  await page.getByRole("checkbox", { name: /Particulier/ }).waitFor();
  await page.getByLabel("Nom", { exact: true }).fill(CLIENT);
  await page.getByLabel("Email", { exact: true }).fill("client-e2e@exemple.com");
  await page.getByLabel("Adresse", { exact: true }).fill("1 place Bellecour");
  await page.getByLabel("Code postal", { exact: true }).fill("69002");
  await page.getByLabel("Ville", { exact: true }).fill("Lyon");
  await page.getByLabel("Objet").fill("Mission de conseil E2E");
  await page.getByLabel("Désignation").fill("Journée de conseil");
  await page.getByLabel("Quantité").fill("2");
  await page.getByLabel("Prix unitaire HT").fill("500");
  await page.getByRole("button", { name: "Créer le devis" }).click();

  await expect(page).toHaveURL(/\/devis\/[0-9a-f-]{36}$/);
  devisId = page.url().split("/").pop() ?? "";
  await expect(page.getByRole("heading", { name: new RegExp(`Devis DE-${annee}-\\d{4}`) })).toBeVisible();
  // Client enregistré et réutilisable
  await expect(page.getByLabel("Client", { exact: true }).locator("option:checked")).toHaveText(new RegExp(CLIENT));
});

test("envoi du devis : lien sécurisé copié", async () => {
  const page = pageA;
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await ouvrir(page, `/devis/${devisId}`);
  await page.getByRole("button", { name: /Envoyer/ }).click();
  const champLien = page.getByLabel(/^Lien sécurisé/);
  await expect(champLien).toHaveValue(/\/p\/[A-Za-z0-9_-]+$/);
  lienPublic = await champLien.inputValue();
  await page.getByRole("button", { name: "Copier" }).click();
  await expect(page.getByRole("button", { name: "Copié ✓" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(lienPublic);
});

test("acceptation du devis en navigation anonyme", async ({ browser }) => {
  const { contexte, page } = await nouveauContexte(browser);
  try {
    await ouvrir(page, lienPublic);
    await expect(page.getByText("Devis transmis par")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Accepter ce devis" })).toBeVisible();
    await page.getByLabel("Vos nom et prénom").fill("Camille Client");
    await page.getByRole("checkbox", { name: /Bon pour accord/ }).check();
    await page.getByRole("button", { name: "Accepter le devis" }).click();
    // La page est revalidée : le bandeau d'acceptation remplace le formulaire
    await expect(page.getByText(/Ce devis a été accepté par Camille Client/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Accepter le devis" })).toHaveCount(0);

    await page.reload();
    await expect(page.getByText(/Ce devis a été accepté par Camille Client/)).toBeVisible();
  } finally {
    await contexte.close();
  }

  await ouvrir(pageA, `/devis/${devisId}`);
  await expect(pageA.getByText(/Accepté en ligne par Camille Client/)).toBeVisible();
});

test("conversion en facture puis émission", async () => {
  const page = pageA;
  await ouvrir(page, `/devis/${devisId}`);
  await page.getByRole("button", { name: "Convertir en facture" }).click();
  await expect(page).toHaveURL(/\/factures\/[0-9a-f-]{36}$/);
  factureId = page.url().split("/").pop() ?? "";
  await expect(page.getByRole("heading", { name: "Facture brouillon" })).toBeVisible();

  await page.getByRole("button", { name: /Émettre facture/ }).click();
  const titre = page.getByRole("heading", { name: new RegExp(`Facture FA-${annee}-\\d{4}`) });
  await expect(titre).toBeVisible();
  numeroFacture = ((await titre.textContent()) ?? "").replace("Facture", "").trim();
  expect(numeroFacture).toMatch(/^FA-\d{4}-\d{4}$/);
  await expect(page.getByText(montant("1 200,00 €")).first()).toBeVisible();
});

test("téléchargement du Factur-X", async () => {
  for (const essai of [1, 2]) {
    // 1er appel : génération + archivage ; 2e : exemplaire archivé servi tel quel
    const r = await pageA.request.get(`/api/facturx/${factureId}?dl=1`);
    expect(r.status(), `essai ${essai} : ${await r.text().catch(() => "")}`.slice(0, 300)).toBe(200);
    expect(r.headers()["content-type"]).toContain("application/pdf");
    const octets = await r.body();
    expect(octets.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(octets.includes(Buffer.from("factur-x.xml"))).toBe(true);
  }
  const xml = await pageA.request.get(`/api/facturx/${factureId}?format=xml`);
  expect(xml.status()).toBe(200);
  expect(await xml.text()).toContain(numeroFacture);
});

test("envoi de la facture : page client et PDF sans compte", async ({ browser }) => {
  await ouvrir(pageA, `/factures/${factureId}`);
  await pageA.getByRole("button", { name: /Envoyer/ }).click();
  const champLien = pageA.getByLabel(/^Lien sécurisé/);
  await expect(champLien).toHaveValue(/\/p\/[A-Za-z0-9_-]+$/);
  const lien = await champLien.inputValue();

  const { contexte, page } = await nouveauContexte(browser);
  try {
    await ouvrir(page, lien);
    await expect(page.getByText(numeroFacture).first()).toBeVisible();
    await expect(page.getByText(/FR7630006000011234567890189/).first()).toBeVisible();
    const pdf = await page.request.get(`${lien}/pdf`);
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()["content-type"]).toContain("application/pdf");
    expect((await pdf.body()).includes(Buffer.from("factur-x.xml"))).toBe(true);
  } finally {
    await contexte.close();
  }
});

test("encaissement partiel", async () => {
  const page = pageA;
  await ouvrir(page, `/factures/${factureId}`);
  await page.getByLabel("Montant").fill("200");
  await page.getByLabel("Référence").fill("Acompte chèque");
  await page.getByRole("button", { name: "Enregistrer l'encaissement" }).click();
  await expect(page.getByRole("cell", { name: "Acompte chèque" })).toBeVisible();
  await expect(page.getByText(montant("1 000,00 €")).first()).toBeVisible();
});

test("dépense non payée", async () => {
  const page = pageA;
  await ouvrir(page, "/depenses");
  const justificatif = Buffer.from(
    "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
  );
  await page.getByLabel(/Justificatif/).setInputFiles({ name: "facture-fournisseur.pdf", mimeType: "application/pdf", buffer: justificatif });
  await page.getByLabel("Fournisseur").fill(FOURNISSEUR);
  await page.getByLabel("Libellé").fill("Papeterie");
  await page.getByLabel("Montant", { exact: true }).fill("120");
  await page.getByLabel("TVA", { exact: true }).selectOption("20");
  await page.getByRole("checkbox", { name: "Déjà payée" }).uncheck();
  await page.getByRole("button", { name: "Ajouter la dépense" }).click();
  await expect(page.getByText("Dépense enregistrée")).toBeVisible();
  const ligne = page.getByRole("row", { name: new RegExp(FOURNISSEUR) });
  await expect(ligne).toContainText(montant("100,00 €"));
  await expect(ligne.getByRole("button", { name: /payée aujourd.hui/i })).toBeVisible();

  // Justificatif stocké dans le bucket privé et relu via une URL signée
  const href = await ligne.getByRole("link", { name: "Voir" }).getAttribute("href");
  expect(href).toMatch(/^\/api\/justificatif\//);
  const piece = await page.request.get(href ?? "");
  expect(piece.status()).toBe(200);
  expect((await piece.body()).subarray(0, 5).toString("latin1")).toBe("%PDF-");
});

test("import d'un relevé CSV et rapprochement", async () => {
  const page = pageA;
  const jour = new Date().toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });
  const csv = [
    "Date;Libellé;Montant",
    `${jour};VIR SEPA ${CLIENT.toUpperCase()} ${numeroFacture};1000,00`,
    `${jour};PRLV ${FOURNISSEUR.toUpperCase()};-120,00`,
  ].join("\n");

  await ouvrir(page, "/banque");
  await page.getByLabel(/Relevé bancaire/).setInputFiles({ name: "releve.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "utf-8") });
  await page.getByRole("button", { name: "Importer" }).click();
  await expect(page.getByRole("link", { name: "À traiter (2)" })).toBeVisible();

  // Réimport : aucun doublon
  await page.getByLabel(/Relevé bancaire/).setInputFiles({ name: "releve.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "utf-8") });
  await page.getByRole("button", { name: "Importer" }).click();
  await expect(page.getByRole("link", { name: "À traiter (2)" })).toBeVisible();

  // Virement client : rapprochement automatique (numéro de facture + montant exact)
  await page.getByRole("button", { name: "Rapprocher automatiquement" }).click();
  await expect(page.getByText("1 encaissement(s) rapproché(s) automatiquement.")).toBeVisible();
  await expect(page.getByRole("link", { name: "À traiter (1)" })).toBeVisible();

  // Prélèvement fournisseur : règlement de la dépense suggérée
  await page.locator("summary", { hasText: `PRLV ${FOURNISSEUR.toUpperCase()}` }).click();
  await page.getByRole("button", { name: `Régler : ${FOURNISSEUR}` }).click();
  await expect(page.getByRole("link", { name: "À traiter (0)" })).toBeVisible();

  await ouvrir(page, "/banque?vue=traitees");
  await expect(page.getByRole("cell", { name: "Encaissement facture" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Dépense", exact: true })).toBeVisible();

  await ouvrir(page, `/factures/${factureId}`);
  await expect(page.getByText("Payée", { exact: true })).toBeVisible();
});

test("export FEC non vide", async () => {
  const r = await pageA.request.get(`/api/fec?debut=${annee}-01-01&fin=${annee}-12-31`);
  expect(r.status()).toBe(200);
  const texte = (await r.body()).toString("latin1");
  const lignes = texte.split(/\r?\n/).filter(Boolean);
  expect(lignes[0].split("\t")[0]).toBe("JournalCode");
  expect(lignes.length).toBeGreaterThan(5);
  expect(texte).toContain(numeroFacture);
  for (const journal of ["VE", "AC", "BQ"]) {
    expect(lignes.some((l) => l.startsWith(`${journal}\t`)), `journal ${journal}`).toBe(true);
  }
});

test("toutes les pages de l'espace client s'affichent", async () => {
  const page = pageA;
  const erreurs: string[] = [];
  const surErreur = (e: Error) => erreurs.push(e.message);
  page.on("pageerror", surErreur);
  try {
    const pages = [
      "/tableau-de-bord", "/devis", "/devis/nouveau", "/factures", "/factures/nouvelle", "/factures/recurrentes",
      "/factures/recurrentes/nouveau", "/relances", "/clients", "/catalogue", "/depenses", "/banque", "/tresorerie",
      "/tva", "/journal", "/etats", "/immobilisations", "/trajets", "/simulateur", "/equipe", "/abonnement", "/compte",
      "/parametres",
    ];
    for (const url of pages) {
      const r = await page.goto(url);
      expect(r?.status(), url).toBe(200);
      await expect(page.locator("h1").first(), url).toBeVisible();
    }
    for (const [url, numero] of [[`/imprimer/devis/${devisId}`, `DE-${annee}-`], [`/imprimer/facture/${factureId}`, numeroFacture]]) {
      expect((await page.goto(url))?.status(), url).toBe(200);
      await expect(page.getByText(numero).first(), url).toBeVisible();
    }
    await page.goto("/clients");
    await page.getByRole("link", { name: CLIENT }).first().click();
    await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name: CLIENT })).toBeVisible();
  } finally {
    page.off("pageerror", surErreur);
  }
  expect(erreurs).toEqual([]);
});

test("reconnexion par email et mot de passe", async ({ browser }) => {
  const { contexte, page } = await nouveauContexte(browser);
  try {
    await connecter(page, emailA);
    await ouvrir(page, "/factures");
    await expect(page.getByText(numeroFacture).first()).toBeVisible();
  } finally {
    await contexte.close();
  }
});

test("un second utilisateur ne voit pas les données du premier", async ({ browser }) => {
  const { contexte, page } = await nouveauContexte(browser);
  try {
    await inscrire(page, emailB);
    await creerEntreprise(page, "732829320", "Société E2E B");

    await ouvrir(page, "/factures");
    await expect(page.getByRole("heading", { name: /Factures/ }).first()).toBeVisible();
    await expect(page.getByText(numeroFacture)).toHaveCount(0);
    await ouvrir(page, "/clients");
    await expect(page.getByText(CLIENT)).toHaveCount(0);

    expect((await page.goto(`/factures/${factureId}`))?.status()).toBe(404);
    expect((await page.goto(`/devis/${devisId}`))?.status()).toBe(404);
    expect((await page.request.get(`/api/facturx/${factureId}`)).status()).toBe(404);

    const fec = await page.request.get(`/api/fec?debut=${annee}-01-01&fin=${annee}-12-31`);
    expect(fec.status()).toBe(200);
    expect((await fec.body()).toString("latin1")).not.toContain(numeroFacture);
  } finally {
    await contexte.close();
  }
});

test("tâche quotidienne protégée par CRON_SECRET", async ({ request }) => {
  const secret = process.env.CRON_SECRET;
  expect(secret, "CRON_SECRET doit être défini pour le test").toBeTruthy();
  expect((await request.get("/api/cron/quotidien")).status()).toBe(401);
  const r = await request.get("/api/cron/quotidien", { headers: { Authorization: `Bearer ${secret}` } });
  expect(r.status()).toBe(200);
  const bilan = (await r.json()) as { erreurs: string[] };
  expect(bilan.erreurs).toEqual([]);
});
