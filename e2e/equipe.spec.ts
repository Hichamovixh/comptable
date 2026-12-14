import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { connecter, emailUnique, MOT_DE_PASSE, nouveauContexte, nouvelleEntreprise, ouvrir, saisirLigne, supabaseAdminTest } from "./outils";

/**
 * Invitation de l'expert-comptable (rôle « comptable ») : son compte (email confirmé) accède à
 * l'entreprise en lecture seule, ne peut rien créer, et exporte le FEC.
 */
test.describe.configure({ mode: "serial" });

const annee = new Date().getFullYear();
const emailComptable = emailUnique("e2e-expert");

let contexte: BrowserContext;
let page: Page;
let raisonSociale = "";
let numeroFacture = "";

test.beforeAll(async ({ browser }) => {
  ({ contexte, page } = await nouvelleEntreprise(browser, "e2e-equipe", "Société Équipe E2E"));
  raisonSociale = (await page.getByRole("combobox").first().locator("option:checked").textContent())?.trim() ?? "";
});

test.afterAll(async () => {
  await contexte?.close();
});

test("le dirigeant émet une facture et invite son expert-comptable", async () => {
  await ouvrir(page, "/factures/nouvelle");
  await page.getByLabel("Client", { exact: true }).selectOption({ label: "+ Nouveau client" });
  await page.getByRole("checkbox", { name: /Particulier/ }).waitFor();
  await page.getByLabel("Nom", { exact: true }).fill("Client Équipe E2E");
  await saisirLigne(page, 1, "Mission", "1", "800");
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await page.getByRole("button", { name: /Émettre facture/ }).click();
  const titre = page.getByRole("heading", { name: new RegExp(`Facture FA-${annee}-\\d{4}`) });
  await expect(titre).toBeVisible();
  numeroFacture = ((await titre.textContent()) ?? "").replace("Facture", "").trim();

  await ouvrir(page, "/equipe");
  await page.getByLabel("Email", { exact: true }).fill(emailComptable);
  await expect(page.getByLabel("Rôle")).toHaveValue("comptable");
  await page.getByRole("button", { name: "Inviter" }).click();
  const ligne = page.getByRole("row", { name: new RegExp(emailComptable.replace(/[.+]/g, "\\$&")) });
  await expect(ligne).toContainText("en attente");
  await expect(ligne).toContainText("Expert-comptable (lecture seule + FEC)");
});

test("l'expert-comptable (email confirmé) accède à l'entreprise en lecture seule", async ({ browser }) => {
  // Compte créé avec un email confirmé : condition du rattachement aux invitations
  const { error } = await supabaseAdminTest().auth.admin.createUser({ email: emailComptable, password: MOT_DE_PASSE, email_confirm: true });
  expect(error).toBeNull();

  const { contexte: c2, page: p2 } = await nouveauContexte(browser);
  try {
    await connecter(p2, emailComptable);
    await expect(p2.getByText("Accès expert-comptable : lecture seule.")).toBeVisible();
    await expect(p2.getByRole("combobox").first().locator("option:checked")).toHaveText(raisonSociale);

    await ouvrir(p2, "/factures");
    await p2.getByRole("link", { name: numeroFacture }).first().click();
    await expect(p2.getByRole("heading", { name: `Facture ${numeroFacture}` })).toBeVisible();
    await expect(p2.getByRole("button", { name: "Enregistrer l'encaissement" })).toHaveCount(0);
    await expect(p2.getByRole("button", { name: "Créer un avoir" })).toHaveCount(0);

    // Aucune création possible : message explicite
    await ouvrir(p2, "/factures/nouvelle");
    await p2.getByLabel("Client", { exact: true }).selectOption({ label: "Client Équipe E2E" });
    await saisirLigne(p2, 1, "Tentative", "1", "10");
    await p2.getByRole("button", { name: "Créer le brouillon" }).click();
    await expect(p2.getByRole("alert").filter({ hasText: "Accès en lecture seule" })).toBeVisible();
    await expect(p2).toHaveURL(/\/factures\/nouvelle/);

    await ouvrir(p2, "/clients");
    await expect(p2.getByRole("button", { name: "Ajouter le client" })).toHaveCount(0);
    await ouvrir(p2, "/equipe");
    await expect(p2.getByRole("button", { name: "Inviter" })).toHaveCount(0);

    // Export du FEC
    const fec = await p2.request.get(`/api/fec?debut=${annee}-01-01&fin=${annee}-12-31`);
    expect(fec.status()).toBe(200);
    expect(fec.headers()["content-disposition"]).toMatch(/FEC\d{8}\.txt/);
    const texte = (await fec.body()).toString("latin1");
    expect(texte.split(/\r?\n/)[0].split("\t")[0]).toBe("JournalCode");
    expect(texte).toContain(numeroFacture);
  } finally {
    await c2.close();
  }

  // L'invitation est consommée : le comptable figure parmi les membres
  await ouvrir(page, "/equipe");
  const ligne = page.getByRole("row", { name: new RegExp(emailComptable.replace(/[.+]/g, "\\$&")) });
  await expect(ligne).toContainText("Expert-comptable (lecture seule + FEC)");
  await expect(ligne).not.toContainText("en attente");
});
