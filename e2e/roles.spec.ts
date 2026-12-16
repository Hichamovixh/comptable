import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import {
  connecter, emailUnique, MOT_DE_PASSE, nouveauContexte, nouvelleEntreprise, ouvrir, saisirLigne, supabaseAdminTest,
} from "./outils";

/**
 * Rôles « membre » et « administrateur » (ce qu'ils peuvent et ne peuvent pas faire), limite de places de
 * l'offre Solo, et expert-comptable invité dont l'email n'est pas confirmé (accès refusé).
 */
test.describe.configure({ mode: "serial" });

const annee = new Date().getFullYear();
const emailMembre = emailUnique("e2e-membre");
const emailAdmin = emailUnique("e2e-admin");
const echapper = (s: string) => s.replace(/[.+]/g, "\\$&");

let contexte: BrowserContext;
let page: Page;
let emailProprietaire = "";

async function compteConfirme(email: string): Promise<void> {
  const { error } = await supabaseAdminTest().auth.admin.createUser({ email, password: MOT_DE_PASSE, email_confirm: true });
  expect(error).toBeNull();
}

async function inviter(p: Page, email: string, role: "membre" | "admin" | "comptable"): Promise<void> {
  await ouvrir(p, "/equipe");
  await p.getByLabel("Email", { exact: true }).fill(email);
  await p.getByLabel("Rôle").selectOption(role);
  await p.getByRole("button", { name: "Inviter" }).click();
}

async function sessionDe(browser: Browser, email: string): Promise<{ c: BrowserContext; p: Page }> {
  const { contexte: c, page: p } = await nouveauContexte(browser);
  await connecter(p, email);
  return { c, p };
}

test.beforeAll(async ({ browser }) => {
  ({ contexte, page, email: emailProprietaire } = await nouvelleEntreprise(browser, "e2e-roles", "Société Rôles E2E"));
});

test.afterAll(async () => {
  await contexte?.close();
});

test("le propriétaire invite un membre et un administrateur (période d'essai : sans limite)", async () => {
  await inviter(page, emailMembre, "membre");
  await expect(page.getByRole("row", { name: new RegExp(echapper(emailMembre)) })).toContainText("en attente");
  await inviter(page, emailAdmin, "admin");
  await expect(page.getByRole("row", { name: new RegExp(echapper(emailAdmin)) })).toContainText("Administrateur");
  await compteConfirme(emailMembre);
  await compteConfirme(emailAdmin);
});

test("membre : devis, factures, clients ; ni équipe, ni paramètres, ni clôture, ni relances automatiques", async ({ browser }) => {
  const { c, p } = await sessionDe(browser, emailMembre);
  try {
    await ouvrir(p, "/factures/nouvelle");
    await p.getByLabel("Client", { exact: true }).selectOption({ label: "+ Nouveau client" });
    await p.getByRole("checkbox", { name: /Particulier/ }).waitFor();
    await p.getByLabel("Nom", { exact: true }).fill("Client du membre E2E");
    await saisirLigne(p, 1, "Mission du membre", "1", "300");
    await p.getByRole("button", { name: "Créer le brouillon" }).click();
    await expect(p).toHaveURL(/\/factures\/[0-9a-f-]{36}$/);
    await p.getByRole("button", { name: /Émettre facture \(360,00/ }).click();
    await expect(p.getByRole("heading", { name: new RegExp(`Facture FA-${annee}-\\d{4}`) })).toBeVisible();
    await expect(p.getByRole("button", { name: "Enregistrer l'encaissement" })).toBeVisible();

    await ouvrir(p, "/equipe");
    await expect(p.getByRole("button", { name: "Inviter" })).toHaveCount(0);
    await expect(p.getByRole("button", { name: /^Retirer l'accès/ })).toHaveCount(0);
    await expect(p.getByText("Un administrateur peut l'inviter")).toBeVisible();

    await ouvrir(p, "/parametres");
    await expect(p.getByText("Lecture seule : seuls les administrateurs modifient ces paramètres.")).toBeVisible();

    await ouvrir(p, "/etats?n=-1");
    await expect(p.getByText(/L'exercice est terminé/)).toBeVisible();
    await expect(p.getByRole("button", { name: "Clôturer l'exercice" })).toHaveCount(0);

    await ouvrir(p, "/relances");
    await expect(p.getByRole("button", { name: /relances automatiques/ })).toHaveCount(0);
  } finally {
    await c.close();
  }
});

test("administrateur : invite, règle, clôture ; ne retire pas le propriétaire", async ({ browser }) => {
  const { c, p } = await sessionDe(browser, emailAdmin);
  try {
    await ouvrir(p, "/equipe");
    await expect(p.getByRole("button", { name: "Inviter" })).toBeVisible();
    await expect(p.getByRole("button", { name: `Retirer l'accès de ${emailProprietaire}` })).toHaveCount(0);
    await expect(p.getByRole("button", { name: `Retirer l'accès de ${emailMembre}` })).toBeVisible();
    await inviter(p, emailUnique("e2e-expert-roles"), "comptable");
    await expect(p.getByRole("status").filter({ hasText: "Invitation enregistrée" })).toBeVisible();

    await ouvrir(p, "/parametres");
    await expect(p.getByText("Lecture seule : seuls les administrateurs")).toHaveCount(0);

    await ouvrir(p, "/etats?n=-1");
    await expect(p.getByRole("button", { name: "Clôturer l'exercice" })).toBeVisible();

    await ouvrir(p, "/relances");
    await expect(p.getByRole("button", { name: "Activer les relances automatiques" })).toBeVisible();
  } finally {
    await c.close();
  }
});

test("offre Solo : collaborateur refusé, expert-comptable accepté ; email non confirmé : accès refusé", async ({ browser }) => {
  const { contexte: c, page: p } = await nouvelleEntreprise(browser, "e2e-solo", "Société Solo E2E");
  try {
    const raison = ((await p.getByRole("combobox").first().locator("option:checked").textContent()) ?? "").trim();
    const admin = supabaseAdminTest();
    const { data: ent, error } = await admin.from("entreprises").select("id").eq("raison_sociale", raison).single();
    expect(error).toBeNull();
    const { error: e2 } = await admin.rpc("maj_abonnement", { p_entreprise: (ent as { id: string }).id, p_statut: "actif", p_plan: "solo" });
    expect(e2).toBeNull();

    await ouvrir(p, "/equipe");
    await expect(p.getByText(/Offre Solo : un seul utilisateur\. Vous pouvez inviter votre expert-comptable/)).toBeVisible();
    await inviter(p, emailUnique("e2e-collab-solo"), "membre");
    await expect(p.getByRole("alert").filter({ hasText: /Offre Solo : un seul utilisateur/ })).toBeVisible();
    await inviter(p, emailUnique("e2e-admin-solo"), "admin");
    await expect(p.getByRole("alert").filter({ hasText: /Offre Solo : un seul utilisateur/ })).toBeVisible();

    const emailExpert = emailUnique("e2e-expert-solo");
    await inviter(p, emailExpert, "comptable");
    await expect(p.getByRole("status").filter({ hasText: "Invitation enregistrée" })).toBeVisible();
    await expect(p.getByRole("row", { name: new RegExp(echapper(emailExpert)) })).toContainText("en attente");

    // Compte dont l'email n'est pas confirmé (état d'une inscription en attente du lien d'activation)
    const { error: e3 } = await admin.auth.admin.createUser({ email: emailExpert, password: MOT_DE_PASSE, email_confirm: false });
    expect(e3).toBeNull();
    const { contexte: c2, page: p2 } = await nouveauContexte(browser);
    try {
      await ouvrir(p2, "/login");
      await p2.getByLabel("Email").fill(emailExpert);
      await p2.getByLabel("Mot de passe").fill(MOT_DE_PASSE);
      await p2.getByRole("button", { name: "Se connecter" }).click();
      await expect(p2.getByRole("alert").filter({ hasText: "Confirmez votre email (lien reçu)" })).toBeVisible();
      await expect(p2).toHaveURL(/\/login/);
      await ouvrir(p2, "/tableau-de-bord");
      await expect(p2).toHaveURL(/\/login/);
    } finally {
      await c2.close();
    }
    // L'invitation reste en attente : aucun rattachement sans email confirmé
    await ouvrir(p, "/equipe");
    await expect(p.getByRole("row", { name: new RegExp(echapper(emailExpert)) })).toContainText("en attente");
  } finally {
    await c.close();
  }
});

test("expert-comptable invité qui s'inscrit par l'interface : accès seulement avec un email confirmé, en lecture seule", async ({ browser }) => {
  const emailExpert = emailUnique("e2e-expert-inscription");
  await inviter(page, emailExpert, "comptable");
  await expect(page.getByRole("status").filter({ hasText: "Invitation enregistrée" })).toBeVisible();

  const { contexte: c2, page: p2 } = await nouveauContexte(browser);
  try {
    await ouvrir(p2, "/inscription");
    await p2.getByLabel("Email professionnel").fill(emailExpert);
    await p2.getByLabel(/Mot de passe/).fill(MOT_DE_PASSE);
    await p2.getByRole("checkbox").check();
    await p2.getByRole("button", { name: "Créer mon compte" }).click();
    await expect(p2.getByRole("status").or(p2.getByRole("heading", { name: /Bienvenue|Ajouter une entreprise/ })).first()).toBeVisible();

    const { data } = await supabaseAdminTest().auth.admin.listUsers({ page: 1, perPage: 1000 });
    const compte = data.users.find((u) => u.email === emailExpert);
    expect(compte, "compte créé par l'inscription").toBeTruthy();
    if (!compte!.email_confirmed_at) {
      // Confirmation d'email exigée (production) : ni session, ni rattachement avant le lien d'activation
      await expect(p2.getByRole("status").filter({ hasText: /Vérifiez votre boîte mail/ })).toBeVisible();
      await ouvrir(p2, "/tableau-de-bord");
      await expect(p2).toHaveURL(/\/login/);
      await ouvrir(page, "/equipe");
      await expect(page.getByRole("row", { name: new RegExp(echapper(emailExpert)) })).toContainText("en attente");
    } else {
      // Pile de test sans confirmation d'email (l'inscription vaut confirmation) : rattaché en lecture seule
      await expect(p2.getByRole("heading", { name: "Ajouter une entreprise" })).toBeVisible();
      await ouvrir(p2, "/tableau-de-bord");
      await expect(p2.getByText("Accès expert-comptable : lecture seule.")).toBeVisible();
      await ouvrir(p2, "/factures/nouvelle");
      await p2.getByLabel("Client", { exact: true }).selectOption({ label: "Client du membre E2E" });
      await saisirLigne(p2, 1, "Tentative", "1", "10");
      await p2.getByRole("button", { name: "Créer le brouillon" }).click();
      await expect(p2.getByRole("alert").filter({ hasText: "Accès en lecture seule" })).toBeVisible();
    }
  } finally {
    await c2.close();
  }
});
