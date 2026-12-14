import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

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

/** Contexte de navigation isolé (cookies propres) avec confirmations acceptées. */
export async function nouveauContexte(browser: Browser): Promise<{ contexte: BrowserContext; page: Page }> {
  const contexte = await browser.newContext();
  const page = await contexte.newPage();
  accepterConfirmations(page);
  return { contexte, page };
}

/** Nouveau compte + nouvelle entreprise (données propres à chaque spec et à chaque exécution). */
export async function nouvelleEntreprise(
  browser: Browser,
  prefixe: string,
  raisonSociale: string,
): Promise<{ contexte: BrowserContext; page: Page; email: string }> {
  const { contexte, page } = await nouveauContexte(browser);
  const email = emailUnique(prefixe);
  await inscrire(page, email);
  await creerEntreprise(page, "552032534", `${raisonSociale} ${Date.now().toString(36)}`);
  return { contexte, page, email };
}

/** Date du jour (fuseau de Paris) décalée de n jours, au format AAAA-MM-JJ. */
export function jourDecale(n = 0): string {
  const d = new Date(Date.now() + n * 86_400_000);
  return d.toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
}

/** Identifiant (UUID) en fin d'URL. */
export function idDepuisUrl(page: Page): string {
  return page.url().split("?")[0].split("/").pop() ?? "";
}

/**
 * Client « service » de la pile Supabase LOCALE (clé secrète de démonstration, publique par conception) :
 * réservé aux manipulations de test impossibles par l'interface (dates passées, email confirmé…).
 */
export function supabaseAdminTest(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const cle = process.env.SUPABASE_SECRET_KEY;
  if (!url || !cle) throw new Error("NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SECRET_KEY requis pour ce test");
  return createClient(url, cle, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Saisit une ligne de document (désignation, quantité, prix HT) dans l'éditeur de lignes. */
export async function saisirLigne(page: Page, n: number, designation: string, quantite: string, prix: string): Promise<void> {
  await page.getByLabel(`Désignation, ligne ${n}`, { exact: true }).fill(designation);
  await page.getByLabel(`Quantité, ligne ${n}`, { exact: true }).fill(quantite);
  await page.getByLabel(`Prix unitaire HT, ligne ${n}`, { exact: true }).fill(prix);
}
