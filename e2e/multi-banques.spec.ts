import { expect, test, type Page } from "@playwright/test";
import { idDepuisUrl, jourDecale, nouvelleEntreprise, ouvrir, saisirLigne } from "./outils";

const IBAN_EPARGNE = "FR7630006000011234567890189";
const LIBELLE = "Compte pro E2E";
const NOM = `${LIBELLE} (512101)`;

/** Formulaire de l'application identifié par le libellé de son bouton d'envoi. */
function formulaire(page: Page, bouton: string) {
  return page.locator("form").filter({ has: page.getByRole("button", { name: bouton, exact: true }) });
}

/**
 * Plusieurs comptes bancaires : création d'un second compte (512101), facture réglable sur ce compte (IBAN imprimé),
 * import OFX reconnu par son identifiant de compte, rapprochement limité au compte, virement interne (580000), FEC.
 */
test("second compte bancaire : import OFX, rapprochement, virement interne et FEC", async ({ browser }) => {
  const { contexte, page } = await nouvelleEntreprise(browser, "e2e-multi-banques", "Société Multi-banques E2E");
  try {
    // 1. Création du second compte
    await ouvrir(page, "/banque/comptes");
    await expect(page.getByRole("cell", { name: /Compte principal \(512000\)/ })).toBeVisible();
    const creation = formulaire(page, "Créer le compte");
    await creation.getByLabel("Libellé du compte", { exact: true }).fill(LIBELLE);
    await creation.getByLabel("Banque", { exact: true }).fill("Banque E2E");
    await creation.getByLabel("IBAN", { exact: true }).fill("fr76 3000 6000 0112 3456 7890 189");
    await creation.getByLabel("BIC", { exact: true }).fill("AGRIFRPP");
    await creation.getByRole("button", { name: "Créer le compte" }).click();
    await expect(page.getByRole("cell", { name: new RegExp(NOM.replace(/[()]/g, "\\$&")) })).toBeVisible();
    await expect(page.getByText(IBAN_EPARGNE.replace(/(.{4})/g, "$1 ").trim())).toBeVisible();

    // 2. Facture réglable sur le second compte : son IBAN est figé à l'émission
    await ouvrir(page, "/factures/nouvelle");
    await page.getByLabel("Client", { exact: true }).selectOption({ label: "+ Nouveau client" });
    await page.getByRole("checkbox", { name: /Particulier/ }).waitFor();
    await page.getByLabel("Nom", { exact: true }).fill("Client Multi-banques E2E");
    await saisirLigne(page, 1, "Prestation", "1", "250");
    const reglement = page.getByLabel(/Compte de règlement/);
    const optionPro = reglement.locator("option", { hasText: NOM });
    await expect(optionPro).toHaveText(`${NOM} · ${IBAN_EPARGNE.replace(/(.{4})/g, "$1 ").trim()}`);
    await reglement.selectOption((await optionPro.getAttribute("value")) ?? "");
    await page.getByRole("button", { name: "Créer le brouillon" }).click();
    await expect(page).toHaveURL(/\/factures\/[0-9a-f-]{36}$/);
    const factureId = idDepuisUrl(page);
    await page.getByRole("button", { name: /Émettre facture \(300,00/ }).click();
    const titre = page.getByRole("heading", { name: /Facture FA-\d{4}-\d{4}/ });
    await expect(titre).toBeVisible();
    const numero = ((await titre.textContent()) ?? "").replace("Facture", "").trim();

    await ouvrir(page, `/imprimer/facture/${factureId}`);
    await expect(page.getByText(`IBAN : ${IBAN_EPARGNE}`)).toBeVisible();

    // 3. Import OFX : compte reconnu par banque + guichet + numéro de compte
    const d = jourDecale(0).replaceAll("-", "");
    const id = Date.now();
    const ofx = [
      "OFXHEADER:100", "DATA:OFXSGML", "VERSION:102", "",
      "<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>EUR",
      "<BANKACCTFROM><BANKID>30006<BRANCHID>00001<ACCTID>12345678901<ACCTTYPE>CHECKING</BANKACCTFROM><BANKTRANLIST>",
      `<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>${d}<TRNAMT>300.00<FITID>MB-${id}-1<NAME>VIR CLIENT MULTI<MEMO>${numero}`,
      `<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>${d}<TRNAMT>-80.00<FITID>MB-${id}-2<NAME>VIREMENT VERS COMPTE COURANT`,
      `</BANKTRANLIST><LEDGERBAL><BALAMT>220.00<DTASOF>${d}</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`,
    ].join("\n");
    const fichier = { name: "releve-pro.ofx", mimeType: "application/x-ofx", buffer: Buffer.from(ofx, "latin1") };

    await ouvrir(page, "/banque");
    await expect(page.getByLabel("Compte bancaire du relevé", { exact: true })).toHaveValue("auto");
    await page.getByLabel(/Relevé bancaire/).setInputFiles(fichier);
    await page.getByRole("button", { name: "Importer" }).click();
    await expect(page.getByText(`2 opération(s) importée(s) sur ${NOM} (compte reconnu dans le fichier)`)).toBeVisible();
    await expect(page.getByRole("link", { name: "À traiter (2)" })).toBeVisible();

    // Choisir explicitement le compte principal pour ce relevé est refusé (identifiant du fichier)
    await page.getByLabel("Compte bancaire du relevé", { exact: true }).selectOption({ label: "Compte principal (512000)" });
    await page.getByLabel(/Relevé bancaire/).setInputFiles(fichier);
    await page.getByRole("button", { name: "Importer" }).click();
    await expect(page.getByText(/Ce relevé appartient au compte « Compte pro E2E \(512101\) »/)).toBeVisible();

    // 4. Rapprochement : l'encaissement va sur le compte de règlement de la facture
    await page.getByRole("button", { name: "Rapprocher automatiquement" }).click();
    await expect(page.getByText("1 encaissement(s) rapproché(s) automatiquement.")).toBeVisible();
    await expect(page.getByRole("link", { name: "À traiter (1)" })).toBeVisible();

    // 5. Virement interne depuis le relevé (sortie du compte pro vers le compte principal)
    await page.locator("summary", { hasText: "VIREMENT VERS COMPTE COURANT" }).click();
    await page.getByLabel("Virement interne vers", { exact: true }).selectOption({ label: "Compte principal (512000)" });
    await page.getByRole("button", { name: "Rapprocher le virement" }).click();
    await expect(page.getByRole("link", { name: "À traiter (0)" })).toBeVisible();

    // 6. Virement interne saisi directement (compte principal vers compte pro)
    await ouvrir(page, "/banque/comptes");
    const virement = formulaire(page, "Enregistrer le virement");
    await virement.getByLabel("Compte débité", { exact: true }).selectOption({ label: "Compte principal (512000)" });
    await virement.getByLabel("Compte crédité", { exact: true }).selectOption({ label: NOM });
    await virement.getByLabel("Date", { exact: true }).fill(jourDecale(0));
    await virement.getByLabel("Montant", { exact: true }).fill("30");
    await virement.getByRole("button", { name: "Enregistrer le virement" }).click();
    // Soldes : compte pro 300 − 80 + 30 = 250 ; compte principal 80 − 30 = 50 ; total 300
    const ligne = (nom: RegExp) => page.getByRole("row").filter({ has: page.getByRole("cell", { name: nom }) });
    await expect(ligne(/Compte pro E2E \(512101\)/).getByRole("cell", { name: /250,00/ })).toBeVisible();
    await expect(ligne(/Compte principal \(512000\)/).getByRole("cell", { name: /50,00/ })).toBeVisible();
    await expect(ligne(/Total des comptes actifs/).getByRole("cell", { name: /300,00/ })).toBeVisible();

    await ouvrir(page, `/factures/${factureId}`);
    await expect(page.getByText("Payée", { exact: true })).toBeVisible();

    // 7. FEC : un CompteNum par compte bancaire, virements via 580000 soldé
    const annee = jourDecale(0).slice(0, 4);
    const r = await page.request.get(`/api/fec?debut=${annee}-01-01&fin=${annee}-12-31`);
    expect(r.status()).toBe(200);
    const lignes = (await r.body()).toString("latin1").split(/\r?\n/).filter(Boolean).map((l) => l.split("\t"));
    const entete = lignes[0];
    const col = (nom: string) => entete.indexOf(nom);
    const corps = lignes.slice(1);
    const montantFec = (v: string) => Number(v.replace(",", ".") || "0");
    const solde = (compte: string) =>
      Math.round(corps.filter((l) => l[col("CompteNum")] === compte).reduce((t, l) => t + montantFec(l[col("Debit")]) - montantFec(l[col("Credit")]), 0) * 100) / 100;
    expect(corps.some((l) => l[col("CompteNum")] === "512101" && l[col("CompteLib")] === `Banque ${LIBELLE}`)).toBe(true);
    expect(solde("512101")).toBe(250);
    expect(solde("512000")).toBe(50);
    expect(corps.some((l) => l[col("CompteNum")] === "580000")).toBe(true);
    expect(solde("580000")).toBe(0);
  } finally {
    await contexte.close();
  }
});
