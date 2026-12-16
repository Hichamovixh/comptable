import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { deflateSync } from "node:zlib";
import { fichierDemonstration, identifiantDemonstration, xmlDemonstration } from "./demonstration";
import { extraireXmlFacturX } from "./extraction-pdf";
import { donneesFactureRecue, ErreurLectureCII, lireFactureCII, parserXml } from "./lecture-cii";

const XML_MINIMAL = `<?xml version="1.0" encoding="UTF-8"?>
<!-- commentaire -->
<rsm:CrossIndustryInvoice xmlns:rsm="urn:a" xmlns:ram="urn:b" xmlns:udt="urn:c">
  <rsm:ExchangedDocument>
    <ram:ID>F-2026-042</ram:ID>
    <ram:TypeCode>380</ram:TypeCode>
    <ram:IssueDateTime><udt:DateTimeString format="102">20261201</udt:DateTimeString></ram:IssueDateTime>
  </rsm:ExchangedDocument>
  <rsm:SupplyChainTradeTransaction>
    <ram:IncludedSupplyChainTradeLineItem>
      <ram:SpecifiedTradeProduct><ram:Name><![CDATA[Conseil <stratégie> & suivi]]></ram:Name></ram:SpecifiedTradeProduct>
      <ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="DAY">2</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>
      <ram:SpecifiedLineTradeSettlement><ram:ApplicableTradeTax><ram:RateApplicablePercent>20</ram:RateApplicablePercent></ram:ApplicableTradeTax>
        <ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>1000.00</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation>
      </ram:SpecifiedLineTradeSettlement>
    </ram:IncludedSupplyChainTradeLineItem>
    <ram:ApplicableHeaderTradeAgreement>
      <ram:SellerTradeParty><ram:Name>Dupont &amp; Fils</ram:Name>
        <ram:SpecifiedLegalOrganization><ram:ID schemeID="0002">900000019</ram:ID></ram:SpecifiedLegalOrganization>
        <ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">FR12900000019</ram:ID></ram:SpecifiedTaxRegistration>
      </ram:SellerTradeParty>
      <ram:BuyerTradeParty><ram:Name>Client</ram:Name><ram:GlobalID schemeID="0009">55203253400017</ram:GlobalID></ram:BuyerTradeParty>
    </ram:ApplicableHeaderTradeAgreement>
    <ram:ApplicableHeaderTradeSettlement>
      <ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>
      <ram:ApplicableTradeTax><ram:CalculatedAmount>200.00</ram:CalculatedAmount><ram:BasisAmount>1000.00</ram:BasisAmount><ram:CategoryCode>S</ram:CategoryCode><ram:RateApplicablePercent>20</ram:RateApplicablePercent></ram:ApplicableTradeTax>
      <ram:SpecifiedTradePaymentTerms><ram:DueDateDateTime><udt:DateTimeString format="102">20261231</udt:DateTimeString></ram:DueDateDateTime></ram:SpecifiedTradePaymentTerms>
      <ram:SpecifiedTradeSettlementHeaderMonetarySummation>
        <ram:TaxBasisTotalAmount>1000.00</ram:TaxBasisTotalAmount>
        <ram:TaxTotalAmount currencyID="USD">215.00</ram:TaxTotalAmount>
        <ram:TaxTotalAmount currencyID="EUR">200.00</ram:TaxTotalAmount>
        <ram:GrandTotalAmount>1200.00</ram:GrandTotalAmount>
        <ram:DuePayableAmount>1200.00</ram:DuePayableAmount>
      </ram:SpecifiedTradeSettlementHeaderMonetarySummation>
    </ram:ApplicableHeaderTradeSettlement>
  </rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>`;

test("lecture d'un XML CII : en-tête, parties, totaux, lignes, entités et CDATA", () => {
  const f = lireFactureCII(XML_MINIMAL);
  assert.equal(f.numero, "F-2026-042");
  assert.equal(f.typeDocument, "380");
  assert.equal(f.dateEmission, "2026-12-01");
  assert.equal(f.dateEcheance, "2026-12-31");
  assert.deepEqual(f.fournisseur, { nom: "Dupont & Fils", siren: "900000019", tva: "FR12900000019", adresseElectronique: "" });
  assert.equal(f.client.siren, "552032534", "SIREN tiré du SIRET (schéma 0009)");
  assert.equal(f.totalHt, 1000);
  assert.equal(f.totalTva, 200, "TVA dans la devise de la facture");
  assert.equal(f.totalTtc, 1200);
  assert.equal(f.lignes[0].designation, "Conseil <stratégie> & suivi");
  assert.equal(f.lignes[0].quantite, 2);
  assert.deepEqual(f.ventilation, [{ categorie: "S", taux: 20, base: 1000, tva: 200 }]);
  assert.deepEqual(f.alertes, []);
  const d = donneesFactureRecue(f);
  assert.equal(d.fournisseur_nom, "Dupont & Fils");
  assert.equal(d.total_ttc, 1200);
});

test("alertes : totaux incohérents, date absente", () => {
  const xml = XML_MINIMAL.replace("<ram:GrandTotalAmount>1200.00", "<ram:GrandTotalAmount>1250.00").replace("20261201", "2026-12-01");
  const f = lireFactureCII(xml);
  assert.equal(f.dateEmission, null);
  assert.ok(f.alertes.some((a) => a.startsWith("Totaux incohérents")));
  assert.ok(f.alertes.some((a) => a.startsWith("Date d'émission")));
});

test("documents refusés : DTD/entités, UBL, XML mal formé, numéro absent", () => {
  const bombe = `<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaa">]><x>&a;</x>`;
  assert.throws(() => parserXml(bombe), ErreurLectureCII);
  assert.throws(() => lireFactureCII(`<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"/>`), /UBL/);
  assert.throws(() => lireFactureCII("<a><b></a>"), ErreurLectureCII);
  assert.throws(() => lireFactureCII("<a></a><b></b>"), ErreurLectureCII);
  assert.throws(() => lireFactureCII("pas du xml"), ErreurLectureCII);
  assert.throws(() => lireFactureCII(XML_MINIMAL.replace("<ram:ID>F-2026-042</ram:ID>", "")), /Numéro/);
  assert.throws(() => parserXml("<a>" + "<b>".repeat(100) + "</b>".repeat(100) + "</a>"), /profond/);
});

test("Factur-X produit par l'application : XML embarqué retrouvé et relu", async () => {
  const id = identifiantDemonstration("2026-12-15", 1, "552032534");
  const fichier = await fichierDemonstration(id, { nom: "HD Conseil" });
  const xml = extraireXmlFacturX(fichier.contenu);
  assert.equal(xml, xmlDemonstration(id, { nom: "HD Conseil" }));
  const f = lireFactureCII(xml);
  assert.equal(f.fournisseur.siren, "900000027");
  assert.equal(f.client.siren, "552032534");
  assert.equal(f.totalHt, 234.0);
  assert.equal(f.totalTva, 43.32);
  assert.deepEqual(f.alertes, []);
});

test("exemple Factur-X du dépôt", () => {
  const f = lireFactureCII(extraireXmlFacturX(readFileSync("exemple-facturx.pdf")));
  assert.equal(f.numero, "FA-2026-0001");
  assert.equal(f.totalTtc, 1866.09);
});

test("PDF minimal : flux compressé (Flate) ou non, longueur indirecte, refus", () => {
  const xml = Buffer.from(XML_MINIMAL, "utf8");
  const comp = deflateSync(xml);
  const pdfFlate = Buffer.concat([
    Buffer.from("%PDF-1.7\n1 0 obj\n<< /Type /Filespec /F (factur-x.xml) /EF << /F 2 0 R >> >>\nendobj\n2 0 obj\n<< /Type /EmbeddedFile /Filter /FlateDecode /Length 3 0 R >>\nstream\n", "latin1"),
    comp,
    Buffer.from(`\nendstream\nendobj\n3 0 obj\n${comp.length}\nendobj\n%%EOF\n`, "latin1"),
  ]);
  assert.equal(lireFactureCII(extraireXmlFacturX(pdfFlate)).numero, "F-2026-042");
  const pdfBrut = Buffer.concat([Buffer.from("%PDF-1.4\n5 0 obj\n<< /Type /EmbeddedFile >>\nstream\r\n", "latin1"), xml, Buffer.from("\r\nendstream\nendobj\n", "latin1")]);
  assert.equal(lireFactureCII(extraireXmlFacturX(pdfBrut)).numero, "F-2026-042");
  assert.throws(() => extraireXmlFacturX(Buffer.from([0x62, 0x6f, 0x6e, 0x6a, 0x6f, 0x75, 0x72])), /pas un PDF/);
  assert.throws(() => extraireXmlFacturX(Buffer.from("%PDF-1.4\n1 0 obj\n<< >>\nstream\nabc\nendstream\nendobj\n")), /Aucun XML/);
});
