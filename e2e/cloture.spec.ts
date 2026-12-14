import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { montant, nouvelleEntreprise, ouvrir, saisirLigne } from "./outils";

/**
 * Clôture de l'exercice précédent : vente, encaissement, immobilisation (218300) et fournitures
 * datées de N-1 → dotations → IS → clôture → opération de N-1 non modifiable → affectation
 * du résultat → FEC de N avec les à-nouveaux (journal AN).
 */
test.describe.configure({ mode: "serial" });

const annee = new Date().getFullYear();
const precedent = annee - 1;
const CLIENT = "Client Clôture E2E";
const FOURNISSEUR = "Papeterie Clôture E2E";

let contexte: BrowserContext;
let page: Page;

test.beforeAll(async ({ browser }) => {
  ({ contexte, page } = await nouvelleEntreprise(browser, "e2e-cloture", "Société Clôture E2E"));
});

test.afterAll(async () => {
  await contexte?.close();
});

test(`vente de 5 000 € HT émise et encaissée en ${precedent}`, async () => {
  await ouvrir(page, "/factures/nouvelle");
  await page.getByLabel("Client", { exact: true }).selectOption({ label: "+ Nouveau client" });
  await page.getByRole("checkbox", { name: /Particulier/ }).waitFor();
  await page.getByLabel("Nom", { exact: true }).fill(CLIENT);
  await page.getByLabel("Objet").fill("Mission annuelle");
  await saisirLigne(page, 1, "Accompagnement", "10", "500");
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(page).toHaveURL(/\/factures\/[0-9a-f-]{36}$/);

  await page.getByLabel("Date d'émission").fill(`${precedent}-06-15`);
  await page.getByRole("button", { name: /Émettre facture \(6\s000,00/ }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`Facture FA-${precedent}-0001`) })).toBeVisible();

  await page.getByLabel("Date", { exact: true }).fill(`${precedent}-07-10`);
  await page.getByLabel("Montant").fill("6000");
  await page.getByRole("button", { name: "Enregistrer l'encaissement" }).click();
  await expect(page.getByText("Payée", { exact: true })).toBeVisible();
});

async function depense(date: string, fournisseur: string, compte: string, montantTtc: string): Promise<void> {
  await page.getByLabel("Date de la facture").fill(date);
  await page.getByLabel("Fournisseur").fill(fournisseur);
  await page.getByLabel("Catégorie").selectOption(compte);
  await page.getByLabel("Montant", { exact: true }).fill(montantTtc);
  await page.getByLabel("TVA", { exact: true }).selectOption("20");
  await page.getByLabel("Payée le").fill(date);
  await page.getByRole("button", { name: "Ajouter la dépense" }).click();
  await expect(page.getByText("Dépense enregistrée")).toBeVisible();
}

test(`ordinateur (immobilisation 218300) et fournitures achetés en ${precedent}`, async () => {
  await ouvrir(page, "/depenses");
  await depense(`${precedent}-07-01`, "Informatique Clôture E2E", "218300", "2160");
  await depense(`${precedent}-09-01`, FOURNISSEUR, "606400", "120");

  await ouvrir(page, `/depenses?annee=${precedent}`);
  await expect(page.getByRole("row", { name: /Informatique Clôture E2E/ })).toContainText(montant("1 800,00 €"));
  await expect(page.getByRole("row", { name: new RegExp(FOURNISSEUR) })).toContainText(montant("100,00 €"));

  // Fiche d'immobilisation créée automatiquement (3 ans pour du matériel informatique)
  await ouvrir(page, "/immobilisations");
  await expect(page.getByText("Informatique Clôture E2E").first()).toBeVisible();
  await expect(page.getByLabel("Durée (années)")).toHaveValue("3");
});

test("dotations aux amortissements puis IS de l'exercice précédent", async () => {
  await ouvrir(page, "/etats?n=-1");
  await expect(page.getByText(`Exercice du 01/01/${precedent} au 31/12/${precedent} (clos)`)).toBeVisible();
  // 1 800 € sur 36 mois, prorata du 01/07 au 31/12 (180 j / 360) : 300 €
  await page.getByRole("button", { name: /Comptabiliser les dotations \(300,00/ }).click();
  // Le bouton disparaît à la revalidation : l'état de la checklist fait foi
  await expect(page.getByRole("button", { name: "Annuler les dotations" })).toBeVisible();
  await expect(page.getByText("Amortissements à jour")).toBeVisible();

  // Résultat avant IS : 5 000 − 300 − 100 = 4 600 € → IS 15 % = 690 €
  await page.getByRole("button", { name: /Comptabiliser l'IS \(690,00/ }).click();
  await expect(page.getByText(/IS comptabilisé : 690,00/)).toBeVisible();
  await expect(page.getByRole("row", { name: /Résultat net/ })).toContainText(montant("3 910,00 €"));
});

test("clôture de l'exercice précédent", async () => {
  await ouvrir(page, "/etats?n=-1");
  await page.getByRole("button", { name: "Clôturer l'exercice" }).click();
  await expect(page.getByText("Clôturé", { exact: true })).toBeVisible();
  await expect(page.getByText(/résultat\s+3\s910,00/)).toBeVisible();
});

test("opération de l'exercice clos : modification refusée avec message", async () => {
  await ouvrir(page, `/depenses?annee=${precedent}`);
  await page.getByRole("button", { name: `Supprimer la dépense ${FOURNISSEUR}` }).click();
  await expect(page.getByRole("alert").filter({ hasText: /Période clôturée : modification impossible/ })).toBeVisible();
  await ouvrir(page, `/depenses?annee=${precedent}`);
  await expect(page.getByRole("row", { name: new RegExp(FOURNISSEUR) })).toBeVisible();

  // Encaissement daté dans l'exercice clos : refusé aussi
  await ouvrir(page, "/factures/nouvelle");
  await page.getByLabel("Client", { exact: true }).selectOption({ label: CLIENT });
  await saisirLigne(page, 1, "Complément", "1", "100");
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(page).toHaveURL(/\/factures\/[0-9a-f-]{36}$/);
  await page.getByLabel("Date d'émission").fill(`${precedent}-12-20`);
  await page.getByRole("button", { name: /Émettre facture/ }).click();
  await expect(page.getByRole("alert").filter({ hasText: /Période clôturée/ })).toBeVisible();
  await page.getByRole("button", { name: "Supprimer le brouillon" }).click();
  await expect(page).toHaveURL(/\/factures$/);
});

test("affectation du résultat en dividendes", async () => {
  await ouvrir(page, "/etats?n=-1");
  const formulaire = page.locator("form", { hasText: "Affectation du résultat" });
  await expect(formulaire.getByLabel("Dividendes")).toHaveValue("3910.00");
  await formulaire.getByRole("button", { name: "Enregistrer l'affectation" }).click();
  await expect(page.getByText(/Résultat affecté le .*dividendes\s+3\s910,00/)).toBeVisible();
  // Plus de réouverture possible une fois le résultat affecté
  await expect(page.getByRole("button", { name: "Rouvrir l'exercice" })).toHaveCount(0);
});

test(`FEC ${annee} : à-nouveaux (journal AN) repris de l'exercice clos`, async () => {
  const r = await page.request.get(`/api/fec?debut=${annee}-01-01&fin=${annee}-12-31`);
  expect(r.status()).toBe(200);
  const lignes = (await r.body()).toString("latin1").split(/\r?\n/).filter(Boolean).map((l) => l.split("\t"));
  const an = lignes.filter((c) => c[0] === "AN");
  expect(an.length).toBeGreaterThan(3);
  const solde = (compte: string) => {
    const l = an.find((c) => c[4] === compte);
    return l ? Number(l[11].replace(",", ".")) - Number(l[12].replace(",", ".")) : 0;
  };
  for (const c of an) expect(c[3], "date des à-nouveaux").toBe(`${annee}0101`);
  // Résultat de l'exercice clos en attente d'affectation, immobilisation brute et amortie, IS à payer
  expect(solde("120000")).toBeCloseTo(-3910, 2);
  expect(solde("218300")).toBeCloseTo(1800, 2);
  expect(solde("281830")).toBeCloseTo(-300, 2);
  expect(solde("444000")).toBeCloseTo(-690, 2);
  // Équilibre des à-nouveaux
  const total = an.reduce((t, c) => t + Number(c[11].replace(",", ".")) - Number(c[12].replace(",", ".")), 0);
  expect(total).toBeCloseTo(0, 2);

  // Écritures d'affectation datées de N, et rien de N-1 hors à-nouveaux
  expect(lignes.some((c) => c[0] === "OD" && c[4] === "457000")).toBe(true);
  expect(lignes.slice(1).every((c) => c[3].startsWith(String(annee)))).toBe(true);
});
