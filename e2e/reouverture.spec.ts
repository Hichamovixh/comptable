import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { montant, nouvelleEntreprise, ouvrir, saisirLigne } from "./outils";

/**
 * Réouverture de l'exercice précédent et annulations, avec un message de confirmation à chaque étape :
 * dotations comptabilisées → annulées → recomptabilisées, IS (dotations alors verrouillées), clôture,
 * affectation (écritures protégées au journal), annulation de l'affectation, réouverture, correction
 * d'une opération de l'exercice rouvert et nouvelle clôture avec le résultat corrigé.
 */
test.describe.configure({ mode: "serial" });

const precedent = new Date().getFullYear() - 1;
const FOURNISSEUR = "Papeterie Réouverture E2E";

let contexte: BrowserContext;
let page: Page;

/** Confirmation affichée en haut de la page (zone qui survit à la disparition du bouton). */
const confirmation = (texte: string | RegExp) => page.getByRole("status").filter({ hasText: texte });

test.beforeAll(async ({ browser }) => {
  ({ contexte, page } = await nouvelleEntreprise(browser, "e2e-reouv", "Société Réouverture E2E"));
});

test.afterAll(async () => {
  await contexte?.close();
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

test(`opérations de ${precedent} : vente, ordinateur immobilisé, fournitures`, async () => {
  await ouvrir(page, "/factures/nouvelle");
  await page.getByLabel("Client", { exact: true }).selectOption({ label: "+ Nouveau client" });
  await page.getByRole("checkbox", { name: /Particulier/ }).waitFor();
  await page.getByLabel("Nom", { exact: true }).fill("Client Réouverture E2E");
  await saisirLigne(page, 1, "Accompagnement", "10", "500");
  await page.getByRole("button", { name: "Créer le brouillon" }).click();
  await expect(page).toHaveURL(/\/factures\/[0-9a-f-]{36}$/);
  await page.getByLabel("Date d'émission").fill(`${precedent}-06-15`);
  await page.getByRole("button", { name: /Émettre facture \(6\s000,00/ }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`Facture FA-${precedent}-0001`) })).toBeVisible();

  await ouvrir(page, "/depenses");
  await depense(`${precedent}-07-01`, "Informatique Réouverture E2E", "218300", "2160");
  await depense(`${precedent}-09-01`, FOURNISSEUR, "606400", "120");
});

test("dotations : comptabilisées, annulées, recomptabilisées (confirmation à chaque fois)", async () => {
  await ouvrir(page, "/etats?n=-1");
  await page.getByRole("button", { name: /Comptabiliser les dotations \(300,00/ }).click();
  await expect(confirmation(/Dotations aux amortissements comptabilisées : 300,00/)).toBeVisible();
  await expect(page.getByText("Amortissements à jour")).toBeVisible();

  await page.getByRole("button", { name: "Annuler les dotations" }).click();
  await expect(confirmation("Dotations de l'exercice annulées")).toBeVisible();
  await expect(page.getByRole("button", { name: "Annuler les dotations" })).toHaveCount(0);

  await page.getByRole("button", { name: /Comptabiliser les dotations \(300,00/ }).click();
  await expect(confirmation(/Dotations aux amortissements comptabilisées : 300,00/)).toBeVisible();
});

test("IS comptabilisé (confirmation) : les dotations ne sont plus annulables sans supprimer l'IS", async () => {
  await ouvrir(page, "/etats?n=-1");
  // 5 000 − 300 − 100 = 4 600 € → IS 15 % = 690 €
  await page.getByRole("button", { name: /Comptabiliser l'IS \(690,00/ }).click();
  await expect(confirmation(new RegExp(`Impôt sur les sociétés de 690,00.* comptabilisé au 31/12/${precedent}`))).toBeVisible();
  await expect(page.getByText(/IS comptabilisé : 690,00/)).toBeVisible();

  await page.getByRole("button", { name: "Annuler les dotations" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /IS de l'exercice déjà comptabilisé/ })).toBeVisible();
  await ouvrir(page, "/etats?n=-1");
  await expect(page.getByRole("row", { name: /Résultat net/ })).toContainText(montant("3 910,00 €"));
});

test("clôture puis affectation : écritures d'affectation protégées au journal", async () => {
  await ouvrir(page, "/etats?n=-1");
  await page.getByRole("button", { name: "Clôturer l'exercice" }).click();
  await expect(confirmation(/Exercice clôturé — résultat 3910\.00/)).toBeVisible();
  await expect(page.getByText("Clôturé", { exact: true })).toBeVisible();

  const formulaire = page.locator("form", { hasText: "Affectation du résultat" });
  await formulaire.getByRole("button", { name: "Enregistrer l'affectation" }).click();
  await expect(confirmation("Affectation enregistrée")).toBeVisible();
  await expect(page.getByRole("button", { name: "Rouvrir l'exercice" })).toHaveCount(0);

  // Journal de l'exercice en cours : l'affectation (pièce AFF-…) n'a pas de bouton de suppression
  await ouvrir(page, "/journal");
  const lignesAffectation = page.getByRole("row", { name: new RegExp(`AFF-${precedent}`) });
  await expect(lignesAffectation.first()).toBeVisible();
  await expect(lignesAffectation.getByRole("button")).toHaveCount(0);
});

test("annulation de l'affectation puis réouverture (confirmations)", async () => {
  await ouvrir(page, "/etats?n=-1");
  await page.getByRole("button", { name: "Annuler l'affectation" }).click();
  await expect(confirmation("Affectation du résultat annulée")).toBeVisible();
  await expect(page.locator("form", { hasText: "Affectation du résultat" })).toBeVisible();

  await page.getByRole("button", { name: "Rouvrir l'exercice" }).click();
  await expect(confirmation(/Exercice rouvert/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Clôturer l'exercice" })).toBeVisible();

  await ouvrir(page, "/journal");
  await expect(page.getByRole("row", { name: new RegExp(`AFF-${precedent}`) })).toHaveCount(0);
});

test("exercice rouvert : correction possible, nouvelle clôture au résultat corrigé", async () => {
  await ouvrir(page, `/depenses?annee=${precedent}`);
  await page.getByRole("button", { name: `Supprimer la dépense ${FOURNISSEUR}` }).click();
  await expect(page.getByRole("row", { name: new RegExp(FOURNISSEUR) })).toHaveCount(0);

  await ouvrir(page, "/etats?n=-1");
  // IS déjà comptabilisé (690 €) : 5 000 − 300 − 690 = 4 010 €
  await expect(page.getByRole("row", { name: /Résultat net/ })).toContainText(montant("4 010,00 €"));
  await page.getByRole("button", { name: "Clôturer l'exercice" }).click();
  await expect(confirmation(/Exercice clôturé — résultat 4010\.00/)).toBeVisible();
  await expect(page.getByText(/résultat\s+4\s010,00/)).toBeVisible();
});
