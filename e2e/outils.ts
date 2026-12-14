import { expect, type Page } from "@playwright/test";

export const MOT_DE_PASSE = "MotDePasse-e2e-2026";

/** Adresse unique par exécution (la pile locale peut être réutilisée entre deux lancements). */
export function emailUnique(prefixe: string): string {
  return `${prefixe}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@exemple.com`;
}

/** Accepte toutes les confirmations window.confirm() (émission, conversion, etc.). */
export function accepterConfirmations(page: Page): void {
  page.on("dialog", (d) => void d.accept());
}

/** Navigation puis attente de l'hydratation (sinon un clic peut partir avant que React n'écoute). */
export async function ouvrir(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
}

export async function inscrire(page: Page, email: string): Promise<void> {
  await ouvrir(page, "/inscription");
  await page.getByLabel("Email professionnel").fill(email);
  await page.getByLabel(/Mot de passe/).fill(MOT_DE_PASSE);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  // Confirmation d'email désactivée sur la pile locale : session immédiate → onboarding
  await expect(page).toHaveURL(/\/bienvenue/);
}

export async function connecter(page: Page, email: string): Promise<void> {
  await ouvrir(page, "/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mot de passe").fill(MOT_DE_PASSE);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/tableau-de-bord/);
}

/** Création manuelle (l'annuaire public peut être injoignable depuis la CI). */
export async function creerEntreprise(page: Page, siren: string, raisonSociale: string): Promise<void> {
  await page.waitForLoadState("networkidle");
  await expect(page.getByLabel("SIREN")).toBeVisible();
  await page.getByLabel("SIREN").fill(siren);
  await page.getByLabel("Raison sociale").fill(raisonSociale);
  await page.getByLabel("Forme juridique").selectOption("SASU");
  await page.getByLabel("Adresse du siège").fill("10 rue de la Paix");
  await page.getByLabel("Code postal").fill("75002");
  await page.getByLabel("Ville").fill("Paris");
  await page.getByRole("button", { name: "Créer l'entreprise" }).click();
  await expect(page).toHaveURL(/\/parametres/);
  await expect(page.getByRole("heading", { name: "Paramètres de la société" })).toBeVisible();
}

/** Montant affiché « 1 200,00 € » (espaces insécables) → expression régulière tolérante. */
export function montant(texte: string): RegExp {
  return new RegExp(texte.replace(/ /g, "[\\s\\u00a0\\u202f]").replace(/\./g, "\\."));
}
