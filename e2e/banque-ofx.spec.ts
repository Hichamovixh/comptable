import { expect, test } from "@playwright/test";
import { idDepuisUrl, jourDecale, nouvelleEntreprise, ouvrir, saisirLigne } from "./outils";

/** Import d'un relevé OFX : opérations créées sans doublon au réimport, virement client rapproché automatiquement. */
test("import d'un relevé OFX et rapprochement automatique", async ({ browser }) => {
  const { contexte, page } = await nouvelleEntreprise(browser, "e2e-ofx", "Société OFX E2E");
  try {
    await ouvrir(page, "/factures/nouvelle");
    await page.getByLabel("Client", { exact: true }).selectOption({ label: "+ Nouveau client" });
    await page.getByRole("checkbox", { name: /Particulier/ }).waitFor();
    await page.getByLabel("Nom", { exact: true }).fill("Client OFX E2E");
    await saisirLigne(page, 1, "Prestation", "1", "100");
    await page.getByRole("button", { name: "Créer le brouillon" }).click();
    await expect(page).toHaveURL(/\/factures\/[0-9a-f-]{36}$/);
    const factureId = idDepuisUrl(page);
    await page.getByRole("button", { name: /Émettre facture \(120,00/ }).click();
    const titre = page.getByRole("heading", { name: /Facture FA-\d{4}-\d{4}/ });
    await expect(titre).toBeVisible();
    const numero = ((await titre.textContent()) ?? "").replace("Facture", "").trim();

    const d = jourDecale(0).replaceAll("-", "");
    const ofx = [
      "OFXHEADER:100", "DATA:OFXSGML", "VERSION:102", "",
      "<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>EUR<BANKTRANLIST>",
      `<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>${d}<TRNAMT>120.00<FITID>E2E-${Date.now()}-1<NAME>VIR CLIENT OFX E2E<MEMO>${numero}`,
      `<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>${d}<TRNAMT>-9.90<FITID>E2E-${Date.now()}-2<NAME>PRLV HEBERGEUR E2E`,
      "</BANKTRANLIST><LEDGERBAL><BALAMT>110.10<DTASOF>" + d + "</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>",
    ].join("\n");
    const fichier = { name: "releve.ofx", mimeType: "application/x-ofx", buffer: Buffer.from(ofx, "latin1") };

    await ouvrir(page, "/banque");
    await page.getByLabel(/Relevé bancaire/).setInputFiles(fichier);
    await page.getByRole("button", { name: "Importer" }).click();
    await expect(page.getByRole("link", { name: "À traiter (2)" })).toBeVisible();
    await expect(page.getByText(`VIR CLIENT OFX E2E - ${numero}`)).toBeVisible();

    // Réimport du même fichier : identifiants FITID déjà connus, aucun doublon
    await page.getByLabel(/Relevé bancaire/).setInputFiles(fichier);
    await page.getByRole("button", { name: "Importer" }).click();
    await expect(page.getByRole("link", { name: "À traiter (2)" })).toBeVisible();

    await page.getByRole("button", { name: "Rapprocher automatiquement" }).click();
    await expect(page.getByText("1 encaissement(s) rapproché(s) automatiquement.")).toBeVisible();
    await expect(page.getByRole("link", { name: "À traiter (1)" })).toBeVisible();

    await ouvrir(page, `/factures/${factureId}`);
    await expect(page.getByText("Payée", { exact: true })).toBeVisible();
  } finally {
    await contexte.close();
  }
});
