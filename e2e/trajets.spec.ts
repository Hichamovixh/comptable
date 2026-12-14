import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { montant, nouvelleEntreprise, ouvrir } from "./outils";

/** Indemnités kilométriques : véhicule, trajets du mois précédent, note de frais (dépense 625100 sans TVA). */
test.describe.configure({ mode: "serial" });

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
// Mois précédent (terminé) : la note de frais n'est proposée que pour un mois clos
const maintenant = new Date();
const precedent = new Date(Date.UTC(maintenant.getFullYear(), maintenant.getMonth() - 1, 5));
const annee = precedent.getUTCFullYear();
const mois = precedent.getUTCMonth() + 1;
const jour = (j: number) => `${annee}-${String(mois).padStart(2, "0")}-${String(j).padStart(2, "0")}`;
const VEHICULE = "Clio E2E";

let contexte: BrowserContext;
let page: Page;
let email = "";

test.beforeAll(async ({ browser }) => {
  ({ contexte, page, email } = await nouvelleEntreprise(browser, "e2e-trajets", "Société Trajets E2E"));
});

test.afterAll(async () => {
  await contexte?.close();
});

test("véhicule de 5 CV déclaré", async () => {
  await ouvrir(page, `/trajets?annee=${annee}`);
  await page.getByLabel("Nom du véhicule").fill(VEHICULE);
  await page.getByLabel("Puissance fiscale (CV)").fill("5");
  await expect(page.getByLabel("Propriétaire (bénéficiaire)")).toHaveValue(email);
  await page.getByRole("button", { name: "Ajouter le véhicule" }).click();
  await expect(page.getByRole("button", { name: "Enregistrer le trajet" })).toBeVisible();
});

async function trajet(date: string, motif: string, km: string, allerRetour: boolean): Promise<void> {
  await page.getByLabel("Date", { exact: true }).fill(date);
  await page.getByLabel("Motif (client, rendez-vous…)").fill(motif);
  await page.getByLabel("Départ").fill("Paris");
  await page.getByLabel("Arrivée").fill("Versailles");
  await page.getByLabel("Distance (km)").fill(km);
  await page.getByRole("checkbox", { name: /Aller-retour/ }).setChecked(allerRetour);
  await page.getByRole("button", { name: "Enregistrer le trajet" }).click();
  await expect(page.getByRole("cell", { name: motif, exact: true })).toBeVisible();
}

test("deux trajets du mois précédent (100 km)", async () => {
  await ouvrir(page, `/trajets?annee=${annee}`);
  await trajet(jour(3), "Rendez-vous client E2E", "40", true); // 80 km
  await trajet(jour(10), "Salon professionnel E2E", "20", false); // 20 km
  const ligne = page.getByRole("row", { name: new RegExp(`^${MOIS[mois - 1]} ${VEHICULE}`) });
  await expect(ligne).toContainText("100");
  // Barème 5 CV jusqu'à 5 000 km : 0,636 €/km → 63,60 €
  await expect(ligne).toContainText(montant("63,60 €"));
});

test("note de frais générée : dépense 625100 à rembourser", async () => {
  await ouvrir(page, `/trajets?annee=${annee}`);
  await page.getByRole("button", { name: `Générer la note de frais de ${MOIS[mois - 1]} (${VEHICULE})` }).click();
  await expect(page.getByRole("link", { name: "Note créée" })).toBeVisible();
  // Trajets figés : plus supprimables
  await expect(page.getByRole("button", { name: /Supprimer le trajet/ })).toHaveCount(0);

  await ouvrir(page, `/depenses?annee=${annee}`);
  const ligne = page.getByRole("row", { name: /Indemnités kilométriques/ });
  await expect(ligne).toContainText(email);
  await expect(ligne).toContainText("Voyages et déplacements"); // compte 625100 (vérifié dans le FEC)
  await expect(ligne).toContainText(montant("63,60 €"));
  await expect(ligne.getByRole("button", { name: /payée aujourd.hui/i })).toBeVisible();

  const r = await page.request.get(`/api/fec?debut=${annee}-01-01&fin=${annee}-12-31`);
  expect(r.status()).toBe(200);
  const lignes = (await r.body()).toString("latin1").split(/\r?\n/).map((l) => l.split("\t"));
  const charge = lignes.find((c) => c[0] === "AC" && c[4] === "625100");
  expect(charge, "écriture 625100 au journal des achats").toBeTruthy();
  expect(charge?.[11]).toBe("63,60");
  expect(lignes.some((c) => c[0] === "AC" && c[4] === "445660"), "aucune TVA déductible sur des IK").toBe(false);
});
