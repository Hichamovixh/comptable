import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { test, devices, type Browser, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { connecter, creerEntreprise, emailUnique, inscrire, jourDecale, MOT_DE_PASSE, ouvrir } from "../e2e/outils";

/**
 * Captures d'écran de l'application réelle (pile Supabase locale + build de production),
 * avec une entreprise de démonstration remplie par l'API, sous la session de l'utilisateur (RLS).
 * Lancement : `npm run captures` (mêmes variables que le test de bout en bout) → dossier captures/images/.
 */
test.describe.configure({ mode: "serial" });

const DOSSIER = "captures/images";
const EMAIL = emailUnique("demo");
const SOCIETE = "Studio Lumen";

type Ligne = { designation: string; quantite: number; unite: string; prix_unitaire_ht: number; taux_tva: number };
const ligne = (designation: string, quantite: number, prix: number, unite = "jour"): Ligne => ({
  designation,
  quantite,
  unite,
  prix_unitaire_ht: prix,
  taux_tva: 20,
});
const ttc = (lignes: Ligne[]): number => Math.round(lignes.reduce((s, l) => s + l.quantite * l.prix_unitaire_ht, 0) * 1.2 * 100) / 100;
const plusJours = (jour: string, n: number): string => {
  const d = new Date(`${jour}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

let factureDetail = "";
let factureRetard = "";

function verifier<T>(r: { data: T; error: { message: string } | null }, quoi: string): T {
  if (r.error) throw new Error(`${quoi} : ${r.error.message}`);
  return r.data;
}

async function clientUtilisateur(): Promise<SupabaseClient> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const cle = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !cle) throw new Error("NEXT_PUBLIC_SUPABASE_URL et NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY requis");
  const sb = createClient(url, cle, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await sb.auth.signInWithPassword({ email: EMAIL, password: MOT_DE_PASSE });
  if (error) throw new Error(`Connexion API : ${error.message}`);
  return sb;
}

async function remplir(sb: SupabaseClient): Promise<void> {
  const adhesions = verifier(await sb.from("membres").select("entreprise_id"), "Adhésions") as { entreprise_id: string }[];
  const ent = adhesions[0]?.entreprise_id;
  if (!ent) throw new Error("Entreprise introuvable");

  verifier(
    await sb
      .from("entreprises")
      .update({
        capital: 1000,
        rcs_ville: "Paris",
        code_ape: "6202A",
        tva_intra: "FR40552032534",
        email: "contact@studio-lumen.fr",
        telephone: "01 84 60 00 00",
        iban: "FR7630006000011234567890189",
        bic: "AGRIFRPP",
        regime_tva: "reel_simplifie",
      })
      .eq("id", ent),
    "Paramètres",
  );

  const clients = verifier(
    await sb
      .from("clients")
      .insert([
        { entreprise_id: ent, nom: "Maison Verdier", siren: "732829320", adresse: "12 quai Saint-Antoine", code_postal: "69002", ville: "Lyon", email: "compta@maison-verdier.fr" },
        { entreprise_id: ent, nom: "Cabinet Aubry Avocats", siren: "443061841", adresse: "48 boulevard Haussmann", code_postal: "75009", ville: "Paris", email: "factures@aubry-avocats.fr" },
        { entreprise_id: ent, nom: "Boulangerie Les Trois Épis", siren: "814512687", adresse: "3 rue des Halles", code_postal: "44000", ville: "Nantes", email: "contact@troisepis.fr" },
        { entreprise_id: ent, nom: "Atelier Morel Architecture", siren: "509876543", adresse: "7 place du Capitole", code_postal: "31000", ville: "Toulouse", email: "admin@morel-archi.fr" },
        { entreprise_id: ent, nom: "Clinique vétérinaire du Parc", siren: "821456390", adresse: "22 avenue Foch", code_postal: "67000", ville: "Strasbourg", email: "gestion@veto-parc.fr" },
      ])
      .select("id, nom"),
    "Clients",
  ) as { id: string; nom: string }[];
  const c = (i: number) => clients[i].id;

  // Factures émises dans l'ordre chronologique (numérotation continue), encaissées ou non
  const plan: { jour: number; client: number; objet: string; lignes: Ligne[]; paye: number | "tout" | 0 }[] = [
    { jour: -165, client: 0, objet: "Audit de l'infrastructure", lignes: [ligne("Audit et cartographie du SI", 3, 650)], paye: "tout" },
    { jour: -150, client: 1, objet: "Migration Microsoft 365", lignes: [ligne("Migration des boîtes Exchange", 1, 3200, "forfait"), ligne("Formation des utilisateurs", 2, 650)], paye: "tout" },
    { jour: -132, client: 2, objet: "Infogérance — juillet", lignes: [ligne("Infogérance mensuelle", 1, 900, "mois")], paye: "tout" },
    { jour: -118, client: 0, objet: "Refonte du réseau", lignes: [ligne("Conception et déploiement réseau", 4, 650)], paye: "tout" },
    { jour: -101, client: 3, objet: "Site vitrine", lignes: [ligne("Création du site vitrine", 1, 3200, "forfait")], paye: "tout" },
    { jour: -90, client: 2, objet: "Infogérance — septembre", lignes: [ligne("Infogérance mensuelle", 1, 900, "mois")], paye: "tout" },
    { jour: -74, client: 1, objet: "Sécurisation Entra ID", lignes: [ligne("Accès conditionnel et MFA", 2, 700)], paye: "tout" },
    { jour: -60, client: 4, objet: "Audit réseau et Wi-Fi", lignes: [ligne("Audit réseau multi-sites", 1, 2400, "forfait")], paye: "tout" },
    { jour: -55, client: 2, objet: "Infogérance — octobre", lignes: [ligne("Infogérance mensuelle", 1, 900, "mois")], paye: 0 },
    { jour: -38, client: 0, objet: "Accompagnement cloud", lignes: [ligne("Accompagnement migration cloud", 5, 650)], paye: 1500 },
    { jour: -20, client: 3, objet: "Évolutions du site", lignes: [ligne("Développement de nouvelles pages", 3, 600)], paye: 0 },
    { jour: -6, client: 1, objet: "Support décembre", lignes: [ligne("Support et administration M365", 2, 600)], paye: 0 },
  ];

  for (const [i, f] of plan.entries()) {
    const emission = jourDecale(f.jour);
    const [cree] = verifier(
      await sb
        .from("factures")
        .insert({ entreprise_id: ent, client_id: c(f.client), objet: f.objet, lignes: f.lignes, date_echeance: plusJours(emission, 30), date_prestation: emission })
        .select("id"),
      `Facture ${f.objet}`,
    ) as { id: string }[];
    verifier(await sb.rpc("emettre_facture", { p_facture_id: cree.id, p_date: emission }), `Émission ${f.objet}`);
    if (f.paye !== 0) {
      const montant = f.paye === "tout" ? ttc(f.lignes) : f.paye;
      const jourPaiement = Math.min(f.jour + 21, -1);
      verifier(
        await sb.from("paiements").insert({ entreprise_id: ent, facture_id: cree.id, date_paiement: jourDecale(jourPaiement), montant, mode: "virement", reference: `VIR ${clients[f.client].nom.toUpperCase()}` }),
        `Encaissement ${f.objet}`,
      );
    }
    if (i === 9) factureDetail = cree.id;
    if (i === 8) factureRetard = cree.id;
  }

  // Brouillon en cours
  verifier(
    await sb.from("factures").insert({ entreprise_id: ent, client_id: c(4), objet: "Maintenance trimestrielle", lignes: [ligne("Maintenance préventive des postes", 1, 750, "forfait")] }),
    "Facture brouillon",
  );

  // Devis
  verifier(
    await sb.from("devis").insert([
      { entreprise_id: ent, client_id: c(4), date_devis: jourDecale(-12), objet: "Déploiement Intune", statut: "envoye", lignes: [ligne("Déploiement Intune et Autopilot", 6, 650), ligne("Documentation et transfert", 1, 900, "forfait")] },
      { entreprise_id: ent, client_id: c(3), date_devis: jourDecale(-4), objet: "Refonte de l'extranet", statut: "envoye", lignes: [ligne("Conception et développement", 1, 4800, "forfait")] },
      { entreprise_id: ent, client_id: c(2), date_devis: jourDecale(0), objet: "Caisse et Wi-Fi boutique", statut: "brouillon", lignes: [ligne("Installation réseau boutique", 1, 1100, "forfait")] },
    ]),
    "Devis",
  );

  // Dépenses avec justificatifs (PDF minimal déposé dans le bucket privé)
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
  const depenses: { jour: number; fournisseur: string; libelle: string; compte: string; ht: number; tva: number; payee: boolean; justif: boolean }[] = [
    { jour: -160, fournisseur: "LDLC Pro", libelle: "Écran 27 pouces", compte: "606300", ht: 299, tva: 59.8, payee: true, justif: true },
    { jour: -145, fournisseur: "OVHcloud", libelle: "Serveur dédié", compte: "651000", ht: 45, tva: 9, payee: true, justif: true },
    { jour: -128, fournisseur: "SNCF Connect", libelle: "Déplacement client Lyon", compte: "625100", ht: 86.36, tva: 8.64, payee: true, justif: true },
    { jour: -110, fournisseur: "Hiscox", libelle: "RC professionnelle", compte: "616000", ht: 540, tva: 0, payee: true, justif: true },
    { jour: -95, fournisseur: "Microsoft", libelle: "Licences Microsoft 365", compte: "651000", ht: 112, tva: 22.4, payee: true, justif: true },
    { jour: -80, fournisseur: "Orange Pro", libelle: "Forfait mobile et fibre", compte: "626000", ht: 58.25, tva: 11.65, payee: true, justif: true },
    { jour: -62, fournisseur: "Qonto", libelle: "Abonnement bancaire", compte: "627000", ht: 29, tva: 0, payee: true, justif: true },
    { jour: -45, fournisseur: "Fnac Pro", libelle: "Clavier et souris", compte: "606400", ht: 74.92, tva: 14.98, payee: true, justif: false },
    { jour: -30, fournisseur: "Udemy Business", libelle: "Formation Azure", compte: "618000", ht: 165, tva: 33, payee: true, justif: true },
    { jour: -15, fournisseur: "Le Comptoir", libelle: "Déjeuner client", compte: "625700", ht: 63.64, tva: 6.36, payee: true, justif: false },
    { jour: -8, fournisseur: "OVHcloud", libelle: "Serveur dédié", compte: "651000", ht: 45, tva: 9, payee: false, justif: true },
    { jour: -3, fournisseur: "Adobe", libelle: "Creative Cloud", compte: "651000", ht: 66.66, tva: 13.33, payee: false, justif: false },
  ];
  for (const d of depenses) {
    const date = jourDecale(d.jour);
    let justificatif_path: string | null = null;
    if (d.justif) {
      justificatif_path = `${ent}/${date.slice(0, 4)}/${randomUUID()}.pdf`;
      verifier(await sb.storage.from("justificatifs").upload(justificatif_path, pdf, { contentType: "application/pdf", upsert: false }), "Justificatif");
    }
    verifier(
      await sb.from("depenses").insert({
        entreprise_id: ent,
        date_depense: date,
        fournisseur: d.fournisseur,
        libelle: d.libelle,
        compte: d.compte,
        montant_ht: d.ht,
        montant_tva: d.tva,
        date_paiement: d.payee ? date : null,
        justificatif_path,
      }),
      `Dépense ${d.fournisseur}`,
    );
  }

  // Relevé bancaire à rapprocher (un virement correspond à la facture « Évolutions du site »)
  verifier(
    await sb.from("operations_bancaires").insert([
      { entreprise_id: ent, date_operation: jourDecale(-2), libelle: "VIR SEPA ATELIER MOREL ARCHITECTURE", montant: 2160, empreinte: `demo-${randomUUID()}` },
      { entreprise_id: ent, date_operation: jourDecale(-3), libelle: "CB ADOBE *CREATIVE CLOUD", montant: -79.99, empreinte: `demo-${randomUUID()}` },
      { entreprise_id: ent, date_operation: jourDecale(-7), libelle: "PRLV SEPA OVH SAS", montant: -54, empreinte: `demo-${randomUUID()}` },
      { entreprise_id: ent, date_operation: jourDecale(-9), libelle: "PRLV URSSAF", montant: -312, empreinte: `demo-${randomUUID()}` },
    ]),
    "Relevé bancaire",
  );
}

async function capturer(page: Page, url: string, nom: string, pleinePage = true): Promise<void> {
  await ouvrir(page, url);
  await page.waitForTimeout(700); // fin des transitions et des graphiques
  await page.screenshot({ path: `${DOSSIER}/${nom}.png`, fullPage: pleinePage });
}

async function contexteConnecte(browser: Browser, options: Parameters<Browser["newContext"]>[0]): Promise<Page> {
  const contexte = await browser.newContext({ locale: "fr-FR", timezoneId: "Europe/Paris", ...options });
  const page = await contexte.newPage();
  page.on("dialog", (d) => void d.accept());
  await connecter(page, EMAIL);
  return page;
}

test.beforeAll(() => {
  mkdirSync(DOSSIER, { recursive: true });
});

test("entreprise de démonstration", async ({ browser }) => {
  const contexte = await browser.newContext();
  const page = await contexte.newPage();
  await inscrire(page, EMAIL);
  await creerEntreprise(page, "552032534", SOCIETE);
  await contexte.close();
  await remplir(await clientUtilisateur());
});

test("captures sur ordinateur", async ({ browser }) => {
  test.setTimeout(300_000);
  const vitrine = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: "fr-FR" });
  const accueil = await vitrine.newPage();
  await capturer(accueil, "/", "00-accueil-public", false);
  await vitrine.close();

  const page = await contexteConnecte(browser, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const ecrans: [string, string][] = [
    ["/tableau-de-bord", "01-tableau-de-bord"],
    ["/factures", "02-factures"],
    [`/factures/${factureDetail}`, "03-facture-detail"],
    [`/imprimer/facture/${factureDetail}`, "04-facture-pdf"],
    ["/factures/nouvelle", "05-nouvelle-facture"],
    ["/devis", "06-devis"],
    ["/clients", "07-clients"],
    ["/depenses", "08-depenses"],
    ["/banque", "09-banque"],
    ["/relances", "10-relances"],
    ["/tva", "11-tva"],
    ["/tresorerie", "12-tresorerie"],
    ["/simulateur", "13-simulateur"],
    ["/etats", "14-etats-financiers"],
    ["/aide", "15-aide"],
    ["/banque/comptes", "16-comptes-bancaires"],
    ["/declarations", "17-declarations"],
    ["/declarations/tva", "18-declaration-tva"],
    ["/e-reporting", "19-e-reporting"],
    ["/parametres", "23-parametres"],
  ];
  for (const [url, nom] of ecrans) await capturer(page, url, nom);
  await page.context().close();
});

test("captures sur téléphone", async ({ browser }) => {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["iPhone 14"];
  const page = await contexteConnecte(browser, { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch });
  await capturer(page, "/tableau-de-bord", "20-mobile-tableau-de-bord", false);
  await capturer(page, `/factures/${factureRetard}`, "21-mobile-facture-en-retard", false);
  await capturer(page, "/depenses", "22-mobile-depenses", false);
  await page.context().close();
});
