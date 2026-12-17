import assert from "node:assert/strict";
import { test } from "node:test";
import { identifiantDemonstration, xmlDemonstration } from "./demonstration";
import { donneesFactureRecue, ErreurLectureCII, lireFactureCII, tauxVersEuro, TAILLE_MAX_XML } from "./lecture-cii";
import { lireFactureXml } from "./lecture-facture";
import { lireFactureUBL } from "./lecture-ubl";

const UBL_FACTURE = `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
  xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
  xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:CustomizationID>urn:cen.eu:en16931:2017</cbc:CustomizationID>
  <cbc:ID>INV-2026-77</cbc:ID>
  <cbc:IssueDate>2026-11-03</cbc:IssueDate>
  <cbc:DueDate>2026-12-03</cbc:DueDate>
  <cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>
  <cbc:DocumentCurrencyCode>USD</cbc:DocumentCurrencyCode>
  <cbc:TaxCurrencyCode>EUR</cbc:TaxCurrencyCode>
  <cac:AccountingSupplierParty><cac:Party>
    <cbc:EndpointID schemeID="0225">900000019</cbc:EndpointID>
    <cac:PartyName><cbc:Name>Nuage US</cbc:Name></cac:PartyName>
    <cac:PartyTaxScheme><cbc:CompanyID>FR 12 900000019</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>
    <cac:PartyLegalEntity><cbc:RegistrationName>Nuage US &amp; Cie</cbc:RegistrationName><cbc:CompanyID schemeID="0002">900000019</cbc:CompanyID></cac:PartyLegalEntity>
  </cac:Party></cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty><cac:Party>
    <cbc:EndpointID schemeID="0009">55203253400017</cbc:EndpointID>
    <cac:PartyLegalEntity><cbc:RegistrationName>HD Conseil</cbc:RegistrationName></cac:PartyLegalEntity>
  </cac:Party></cac:AccountingCustomerParty>
  <cac:TaxExchangeRate>
    <cbc:SourceCurrencyCode>USD</cbc:SourceCurrencyCode>
    <cbc:TargetCurrencyCode>EUR</cbc:TargetCurrencyCode>
    <cbc:CalculationRate>0.92</cbc:CalculationRate>
    <cbc:MathematicOperatorCode>Multiply</cbc:MathematicOperatorCode>
  </cac:TaxExchangeRate>
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="USD">205.50</cbc:TaxAmount>
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="USD">1000.00</cbc:TaxableAmount><cbc:TaxAmount currencyID="USD">200.00</cbc:TaxAmount>
      <cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>20</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory>
    </cac:TaxSubtotal>
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="USD">100.00</cbc:TaxableAmount><cbc:TaxAmount currencyID="USD">5.50</cbc:TaxAmount>
      <cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>5.5</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory>
    </cac:TaxSubtotal>
  </cac:TaxTotal>
  <cac:TaxTotal><cbc:TaxAmount currencyID="EUR">189.06</cbc:TaxAmount></cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="USD">1100.00</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="USD">1100.00</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="USD">1305.50</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount currencyID="USD">1305.50</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
  <cac:InvoiceLine>
    <cbc:ID>1</cbc:ID><cbc:InvoicedQuantity unitCode="DAY">2</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="USD">1000.00</cbc:LineExtensionAmount>
    <cac:Item><cbc:Name><![CDATA[Hébergement <dédié>]]></cbc:Name><cac:ClassifiedTaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>20</cbc:Percent></cac:ClassifiedTaxCategory></cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="USD">500.00</cbc:PriceAmount></cac:Price>
  </cac:InvoiceLine>
  <cac:InvoiceLine>
    <cbc:ID>2</cbc:ID><cbc:InvoicedQuantity unitCode="C62">1</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="USD">100.00</cbc:LineExtensionAmount>
    <cac:Item><cbc:Name>Guide</cbc:Name><cac:ClassifiedTaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>5.5</cbc:Percent></cac:ClassifiedTaxCategory></cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="USD">100.00</cbc:PriceAmount></cac:Price>
  </cac:InvoiceLine>
</Invoice>`;

const UBL_AVOIR = `<CreditNote xmlns="urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2"
  xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
  xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:ID>AV-12</cbc:ID>
  <cbc:IssueDate>2026-11-20</cbc:IssueDate>
  <cbc:CreditNoteTypeCode>381</cbc:CreditNoteTypeCode>
  <cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>
  <cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>F-100</cbc:ID><cbc:IssueDate>2026-11-02</cbc:IssueDate></cac:InvoiceDocumentReference></cac:BillingReference>
  <cac:AccountingSupplierParty><cac:Party>
    <cac:PartyIdentification><cbc:ID schemeID="0009">90000002700015</cbc:ID></cac:PartyIdentification>
    <cac:PartyName><cbc:Name>Imprimerie du Vexin</cbc:Name></cac:PartyName>
  </cac:Party></cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty><cac:Party><cac:PartyLegalEntity><cbc:RegistrationName>HD Conseil</cbc:RegistrationName><cbc:CompanyID>552032534</cbc:CompanyID></cac:PartyLegalEntity></cac:Party></cac:AccountingCustomerParty>
  <cac:PaymentMeans><cbc:PaymentMeansCode>30</cbc:PaymentMeansCode><cbc:PaymentDueDate>2026-12-20</cbc:PaymentDueDate></cac:PaymentMeans>
  <cac:TaxTotal><cbc:TaxAmount currencyID="EUR">10.00</cbc:TaxAmount>
    <cac:TaxSubtotal><cbc:TaxableAmount currencyID="EUR">50.00</cbc:TaxableAmount><cbc:TaxAmount currencyID="EUR">10.00</cbc:TaxAmount>
      <cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>20</cbc:Percent></cac:TaxCategory></cac:TaxSubtotal>
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal><cbc:TaxExclusiveAmount currencyID="EUR">50.00</cbc:TaxExclusiveAmount><cbc:TaxInclusiveAmount currencyID="EUR">60.00</cbc:TaxInclusiveAmount><cbc:PayableAmount currencyID="EUR">60.00</cbc:PayableAmount></cac:LegalMonetaryTotal>
  <cac:CreditNoteLine><cbc:ID>1</cbc:ID><cbc:CreditedQuantity>1</cbc:CreditedQuantity><cbc:LineExtensionAmount currencyID="EUR">50.00</cbc:LineExtensionAmount>
    <cac:Item><cbc:Name>Remise sur brochures</cbc:Name><cac:ClassifiedTaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>20</cbc:Percent></cac:ClassifiedTaxCategory></cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="EUR">50.00</cbc:PriceAmount></cac:Price></cac:CreditNoteLine>
</CreditNote>`;

test("UBL : facture en devise lue comme un CII (parties, totaux, ventilation, lignes, taux de change)", () => {
  const f = lireFactureUBL(UBL_FACTURE);
  assert.equal(f.numero, "INV-2026-77");
  assert.equal(f.typeDocument, "380");
  assert.equal(f.dateEmission, "2026-11-03");
  assert.equal(f.dateEcheance, "2026-12-03");
  assert.equal(f.devise, "USD");
  assert.deepEqual(f.fournisseur, { nom: "Nuage US & Cie", siren: "900000019", tva: "FR12900000019", adresseElectronique: "900000019" });
  assert.equal(f.client.siren, "552032534", "SIREN tiré du SIRET de l'adresse électronique (schéma 0009)");
  assert.equal(f.totalHt, 1100);
  assert.equal(f.totalTva, 205.5, "TVA dans la devise de la facture (BT-110), pas en euros");
  assert.equal(f.totalTtc, 1305.5);
  assert.equal(f.netAPayer, 1305.5);
  assert.deepEqual(f.ventilation, [
    { categorie: "S", taux: 20, base: 1000, tva: 200 },
    { categorie: "S", taux: 5.5, base: 100, tva: 5.5 },
  ]);
  assert.deepEqual(f.lignes[0], { designation: "Hébergement <dédié>", quantite: 2, prixUnitaire: 500, totalHt: 1000, taux: 20 });
  assert.equal(f.tauxChange, 0.92, "taux explicite prioritaire");
  assert.equal(f.factureOrigine, null);
  assert.deepEqual(f.alertes, ["Facture en USD : convertie en euros au taux fourni (1 USD = 0.92 €)"]);
  const d = donneesFactureRecue(f);
  assert.equal(d.taux_change, 0.92);
  assert.equal(d.devise, "USD");
});

test("UBL : taux déduit de la TVA en euros (BT-111), opérateur de division, taux absent", () => {
  const sansTaux = UBL_FACTURE.replace(/<cac:TaxExchangeRate>[\s\S]*?<\/cac:TaxExchangeRate>/, "");
  assert.equal(lireFactureUBL(sansTaux).tauxChange, 0.92, "189,06 / 205,50");
  const division = UBL_FACTURE.replace("<cbc:CalculationRate>0.92", "<cbc:CalculationRate>1.25").replace("Multiply", "Divide");
  assert.equal(lireFactureUBL(division).tauxChange, 0.8);
  const aucun = sansTaux.replace(/<cac:TaxTotal><cbc:TaxAmount currencyID="EUR">189.06<\/cbc:TaxAmount><\/cac:TaxTotal>/, "");
  const f = lireFactureUBL(aucun);
  assert.equal(f.tauxChange, null);
  assert.ok(f.alertes.some((a) => /sans taux de change/.test(a)));
});

test("UBL : avoir (CreditNote) avec référence à la facture d'origine", () => {
  const f = lireFactureUBL(UBL_AVOIR);
  assert.equal(f.typeDocument, "381");
  assert.equal(f.factureOrigine, "F-100");
  assert.equal(f.fournisseur.siren, "900000027", "SIRET de l'identifiant de la partie");
  assert.equal(f.client.siren, "552032534");
  assert.equal(f.dateEcheance, "2026-12-20", "échéance des moyens de paiement");
  assert.equal(f.totalTtc, 60);
  assert.equal(f.lignes[0].quantite, 1);
  assert.equal(f.tauxChange, null);
  assert.deepEqual(f.alertes, []);
  assert.equal(donneesFactureRecue(f).facture_origine_numero, "F-100");
});

test("UBL : mêmes clés que le CII et même lecture par lireFactureXml", () => {
  const ubl = lireFactureXml(UBL_FACTURE);
  assert.equal(ubl.format, "UBL");
  const xmlCii = xmlDemonstration(identifiantDemonstration("2026-12-15", 0, "552032534"), { nom: "HD Conseil" });
  const cii = lireFactureXml(xmlCii);
  assert.equal(cii.format, "CII");
  assert.deepEqual(Object.keys(ubl).sort(), Object.keys(cii).sort());
  assert.deepEqual(Object.keys(donneesFactureRecue(ubl)).sort(), Object.keys(donneesFactureRecue(lireFactureCII(xmlCii))).sort());
  assert.throws(() => lireFactureXml("<Order/>"), /non reconnu/);
});

test("UBL : documents refusés (DTD/entités, profondeur, taille, mal formé, champs obligatoires)", () => {
  assert.throws(() => lireFactureUBL(`<?xml version="1.0"?><!DOCTYPE Invoice [<!ENTITY x SYSTEM "file:///etc/passwd">]><Invoice>&x;</Invoice>`), /DTD/);
  assert.throws(() => lireFactureUBL(`<Invoice>${"<a>".repeat(80)}${"</a>".repeat(80)}</Invoice>`), /profond/);
  assert.throws(() => lireFactureUBL(`<Invoice><cbc:Note>${"x".repeat(TAILLE_MAX_XML)}</cbc:Note></Invoice>`), /volumineux/);
  assert.throws(() => lireFactureUBL("<Invoice><cbc:ID>1</Invoice>"), ErreurLectureCII);
  assert.throws(() => lireFactureUBL("<Invoice/><Invoice/>"), ErreurLectureCII);
  assert.throws(() => lireFactureUBL(UBL_FACTURE.replace("<cbc:ID>INV-2026-77</cbc:ID>", "")), /Numéro/);
  assert.throws(() => lireFactureUBL(UBL_FACTURE.replace(/<cbc:RegistrationName>Nuage US &amp; Cie<\/cbc:RegistrationName>/, "").replace("<cbc:Name>Nuage US</cbc:Name>", "")), /fournisseur/);
  assert.throws(() => lireFactureUBL(UBL_FACTURE.replace("<Invoice ", "<Order ").replace("</Invoice>", "</Order>")), /pas une facture UBL/);
  // Montants illisibles : pas d'exception, alertes
  const f = lireFactureUBL(UBL_FACTURE.replace(">1305.50</cbc:TaxInclusiveAmount>", ">1 305,50</cbc:TaxInclusiveAmount>").replace("<cbc:IssueDate>2026-11-03", "<cbc:IssueDate>2026-02-30"));
  assert.equal(f.totalTtc, null);
  assert.equal(f.dateEmission, null);
  assert.ok(f.alertes.includes("Montants totaux absents ou illisibles"));
  assert.ok(f.alertes.includes("Date d'émission absente ou illisible"));
});

test("CII : taux de change explicite (Factur-X EXTENDED) ou déduit de la TVA en euros", () => {
  const xml = xmlDemonstration(identifiantDemonstration("2026-12-15", 2, "552032534"), { nom: "HD Conseil" });
  const enUsd = xml
    .replace("<ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>", "<ram:InvoiceCurrencyCode>USD</ram:InvoiceCurrencyCode><ram:TaxCurrencyCode>EUR</ram:TaxCurrencyCode>")
    .replace('<ram:TaxTotalAmount currencyID="EUR">', '<ram:TaxTotalAmount currencyID="USD">');
  assert.notEqual(enUsd, xml, "le gabarit contient bien la devise");
  const f = lireFactureCII(enUsd);
  assert.equal(f.devise, "USD");
  assert.equal(f.totalTva, 90, "TVA dans la devise de la facture");
  assert.equal(f.tauxChange, null, "pas de taux : à saisir");
  const avecTvaEur = enUsd.replace("</ram:GrandTotalAmount>", '</ram:GrandTotalAmount><ram:TaxTotalAmount currencyID="EUR">81.00</ram:TaxTotalAmount>');
  assert.equal(lireFactureCII(avecTvaEur).tauxChange, 0.9, "81 / 90 (BT-111 / BT-110)");
  const avecTaux = enUsd.replace(
    "<ram:TaxCurrencyCode>EUR</ram:TaxCurrencyCode>",
    "<ram:TaxCurrencyCode>EUR</ram:TaxCurrencyCode><ram:TaxApplicableTradeCurrencyExchange><ram:SourceCurrencyCode>USD</ram:SourceCurrencyCode><ram:TargetCurrencyCode>EUR</ram:TargetCurrencyCode><ram:ConversionRate>0.9</ram:ConversionRate></ram:TaxApplicableTradeCurrencyExchange>",
  );
  assert.equal(lireFactureCII(avecTaux).tauxChange, 0.9);
});

test("tauxVersEuro : priorités et bornes", () => {
  assert.equal(tauxVersEuro("EUR", [{ source: "USD", cible: "EUR", taux: 2 }], null, null), null);
  assert.equal(tauxVersEuro("USD", [{ source: "EUR", cible: "USD", taux: 1.25 }], null, null), 0.8, "taux inversé");
  assert.equal(tauxVersEuro("USD", [{ source: "GBP", cible: "EUR", taux: 1.2 }], 92, 100), 0.92, "autre devise ignorée");
  assert.equal(tauxVersEuro("USD", [{ source: "USD", cible: "EUR", taux: 0 }], null, 100), null);
  assert.equal(tauxVersEuro("JPY", [], 1, 0), null, "TVA nulle : pas de rapport");
  assert.equal(tauxVersEuro("XXX", [{ source: "XXX", cible: "EUR", taux: 1e9 }], null, null), null, "taux aberrant");
});
