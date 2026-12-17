/**
 * Génération du XML Factur-X (UN/CEFACT CII D16B), profil EN 16931 (« COMFORT »).
 * Module pur (sans dépendance serveur) : testable hors Next.js.
 */
import { categorieRegime, type RegimeClient } from "../tva-internationale";
import { conditionsPaiement, mentionEscompte } from "../identite";
import { MENTION_ESCOMPTE, MENTION_FRANCHISE, MENTION_INDEMNITE, mentionPenalites } from "../mentions";
import type { Client, Entreprise, Facture, Ligne } from "../types";

export const PROFIL_EN16931 = "urn:cen.eu:en16931:2017";

const PAYS: Record<string, string> = {
  france: "FR", belgique: "BE", suisse: "CH", luxembourg: "LU", allemagne: "DE", espagne: "ES",
  italie: "IT", "pays-bas": "NL", portugal: "PT", "royaume-uni": "GB", irlande: "IE", autriche: "AT",
  monaco: "MC", canada: "CA", "etats-unis": "US", "états-unis": "US", maroc: "MA", algerie: "DZ",
  "algérie": "DZ", tunisie: "TN", "sénégal": "SN", senegal: "SN", pologne: "PL", "suède": "SE",
  danemark: "DK", finlande: "FI", "grèce": "GR", roumanie: "RO", "réunion": "RE", guadeloupe: "GP",
  martinique: "MQ", guyane: "GF", mayotte: "YT",
};

export function codePays(pays: string): string {
  const p = (pays || "France").trim();
  if (/^[A-Za-z]{2}$/.test(p)) return p.toUpperCase();
  return PAYS[p.toLowerCase()] ?? "FR";
}

const UNITES: Record<string, string> = {
  j: "DAY", jour: "DAY", jours: "DAY", jr: "DAY",
  h: "HUR", heure: "HUR", heures: "HUR", hr: "HUR",
  min: "MIN", minute: "MIN", minutes: "MIN",
  mois: "MON", an: "ANN", année: "ANN", annee: "ANN", semaine: "WEE", sem: "WEE",
  km: "KMT", kg: "KGM", g: "GRM", m: "MTR", m2: "MTK", "m²": "MTK", m3: "MTQ", l: "LTR", t: "TNE",
  lot: "LO", pack: "PK",
};

/** Code d'unité UN/ECE Rec 20 ; C62 (« unité ») par défaut. */
export function codeUnite(unite: string): string {
  return UNITES[unite.trim().toLowerCase()] ?? "C62";
}

const echap = (s: string | number) =>
  String(s)
    .replace(/[^\u0009\u000A\u000D -퟿-�]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const montant = (n: number) => (Math.round(Number(n) * 100) / 100).toFixed(2);
const qte = (n: number) => String(Math.round(Number(n) * 10000) / 10000);
const date102 = (d: string) => d.slice(0, 10).replaceAll("-", "");
const taux = (n: number) => String(Number(n));

type Categorie = { code: "S" | "E" | "AE" | "K" | "G"; motif?: string; vatex?: string };

function categorieTva(tauxTva: number, e: Entreprise, regime: RegimeClient = "france"): Categorie {
  if (e.regime_tva === "franchise") return { code: "E", motif: MENTION_FRANCHISE, vatex: "VATEX-FR-FRANCHISE" };
  const international = categorieRegime(regime);
  if (international) return international;
  if (tauxTva > 0) return { code: "S" };
  return { code: "E", motif: "Exonération de TVA" };
}

/** EN 16931 interdit un prix net négatif (BR-27) : on reporte le signe sur la quantité. */
function normaliserLigne(l: Ligne): { quantite: number; prix: number; total: number } {
  const total = Math.round(Number(l.quantite) * Number(l.prix_unitaire_ht) * 100) / 100;
  if (Number(l.prix_unitaire_ht) < 0) return { quantite: -Number(l.quantite), prix: -Number(l.prix_unitaire_ht), total };
  return { quantite: Number(l.quantite), prix: Number(l.prix_unitaire_ht), total };
}

function partie(
  balise: "SellerTradeParty" | "BuyerTradeParty",
  p: { nom: string; siren: string; tva: string; adresse: string; cp: string; ville: string; pays: string; email: string; fc?: string },
): string {
  const x: string[] = [`<ram:${balise}>`, `<ram:Name>${echap(p.nom)}</ram:Name>`];
  if (p.siren) {
    x.push(`<ram:SpecifiedLegalOrganization><ram:ID schemeID="0002">${p.siren}</ram:ID></ram:SpecifiedLegalOrganization>`);
  }
  x.push("<ram:PostalTradeAddress>");
  if (p.cp) x.push(`<ram:PostcodeCode>${echap(p.cp)}</ram:PostcodeCode>`);
  if (p.adresse) x.push(`<ram:LineOne>${echap(p.adresse)}</ram:LineOne>`);
  if (p.ville) x.push(`<ram:CityName>${echap(p.ville)}</ram:CityName>`);
  x.push(`<ram:CountryID>${p.pays}</ram:CountryID>`, "</ram:PostalTradeAddress>");
  // Adresse électronique (BT-34 / BT-49) : SIREN, schéma 0225 de l'annuaire français
  if (p.siren) {
    x.push(`<ram:URIUniversalCommunication><ram:URIID schemeID="0225">${p.siren}</ram:URIID></ram:URIUniversalCommunication>`);
  } else if (p.email) {
    x.push(`<ram:URIUniversalCommunication><ram:URIID schemeID="EM">${echap(p.email)}</ram:URIID></ram:URIUniversalCommunication>`);
  }
  if (p.tva) {
    x.push(`<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">${echap(p.tva)}</ram:ID></ram:SpecifiedTaxRegistration>`);
  } else if (p.fc) {
    // BT-32 : identifiant fiscal du vendeur (requis par BR-E-02 sans n° de TVA)
    x.push(`<ram:SpecifiedTaxRegistration><ram:ID schemeID="FC">${echap(p.fc)}</ram:ID></ram:SpecifiedTaxRegistration>`);
  }
  x.push(`</ram:${balise}>`);
  return x.join("");
}

export type EntreeCII = {
  facture: Facture;
  emetteur: Entreprise;
  client: Client;
  origine: { numero: string; date_emission: string } | null;
  dejaPaye?: number;
};

export function genererCII({ facture: f, emetteur: e, client: c, origine, dejaPaye = 0 }: EntreeCII): string {
  if (f.statut !== "emise" || !f.numero || !f.date_emission) {
    throw new Error("Factur-X : seule une facture émise (numérotée) peut être exportée");
  }
  if (f.lignes.length === 0) throw new Error("Factur-X : facture sans ligne");
  const avoir = f.type === "avoir";
  const regime: RegimeClient = c.regime_tva ?? "france";

  // Lignes
  const lignes = f.lignes.map((l, i) => {
    const n = normaliserLigne(l);
    const cat = categorieTva(Number(l.taux_tva), e, regime);
    return [
      "<ram:IncludedSupplyChainTradeLineItem>",
      `<ram:AssociatedDocumentLineDocument><ram:LineID>${i + 1}</ram:LineID></ram:AssociatedDocumentLineDocument>`,
      `<ram:SpecifiedTradeProduct><ram:Name>${echap(l.designation.split("\n")[0].slice(0, 200))}</ram:Name>`,
      l.designation.includes("\n") ? `<ram:Description>${echap(l.designation)}</ram:Description>` : "",
      "</ram:SpecifiedTradeProduct>",
      `<ram:SpecifiedLineTradeAgreement><ram:NetPriceProductTradePrice><ram:ChargeAmount>${montant(n.prix)}</ram:ChargeAmount></ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement>`,
      `<ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="${codeUnite(l.unite)}">${qte(n.quantite)}</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>`,
      "<ram:SpecifiedLineTradeSettlement>",
      `<ram:ApplicableTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>${cat.code}</ram:CategoryCode>`,
      cat.code === "S" ? `<ram:RateApplicablePercent>${taux(l.taux_tva)}</ram:RateApplicablePercent>` : "<ram:RateApplicablePercent>0</ram:RateApplicablePercent>",
      "</ram:ApplicableTradeTax>",
      `<ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>${montant(n.total)}</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation>`,
      "</ram:SpecifiedLineTradeSettlement>",
      "</ram:IncludedSupplyChainTradeLineItem>",
    ].join("");
  });

  // Ventilation par catégorie et taux (recalculée depuis les lignes : identique au calcul SQL)
  const groupes = new Map<string, { cat: Categorie; taux: number; base: number }>();
  for (const l of f.lignes) {
    const cat = categorieTva(Number(l.taux_tva), e, regime);
    const t = cat.code === "S" ? Number(l.taux_tva) : 0;
    const cle = `${cat.code}|${t}`;
    const g = groupes.get(cle) ?? { cat, taux: t, base: 0 };
    g.base = Math.round((g.base + normaliserLigne(l).total) * 100) / 100;
    groupes.set(cle, g);
  }
  const dueDate = e.tva_sur_debits ? "5" : f.nature === "services" ? "72" : "5";
  const taxes = [...groupes.values()].map((g) => {
    const tva = Math.round(((g.base * g.taux) / 100) * 100) / 100;
    return [
      "<ram:ApplicableTradeTax>",
      `<ram:CalculatedAmount>${montant(tva)}</ram:CalculatedAmount>`,
      "<ram:TypeCode>VAT</ram:TypeCode>",
      g.cat.motif ? `<ram:ExemptionReason>${echap(g.cat.motif)}</ram:ExemptionReason>` : "",
      `<ram:BasisAmount>${montant(g.base)}</ram:BasisAmount>`,
      `<ram:CategoryCode>${g.cat.code}</ram:CategoryCode>`,
      g.cat.vatex ? `<ram:ExemptionReasonCode>${g.cat.vatex}</ram:ExemptionReasonCode>` : "",
      g.cat.code === "S" ? `<ram:DueDateTypeCode>${dueDate}</ram:DueDateTypeCode>` : "",
      `<ram:RateApplicablePercent>${taux(g.taux)}</ram:RateApplicablePercent>`,
      "</ram:ApplicableTradeTax>",
    ].join("");
  });
  const totalHt = [...groupes.values()].reduce((s, g) => s + g.base, 0);
  const totalTva = [...groupes.values()].reduce((s, g) => s + Math.round(((g.base * g.taux) / 100) * 100) / 100, 0);
  const totalTtc = Math.round((totalHt + totalTva) * 100) / 100;
  const prepaye = avoir ? 0 : Math.min(Math.max(0, dejaPaye), totalTtc);

  // Notes réglementaires (codes UNTDID 4451)
  // BR-FR-05 : PMD, AAB et PMT obligatoires sur toute facture, avoirs compris
  const notes: [string, string][] = [
    ["PMD", mentionPenalites(e)],
    ["AAB", avoir ? MENTION_ESCOMPTE : mentionEscompte(f.escompte_taux, f.escompte_jours)],
    ["PMT", c.est_professionnel ? MENTION_INDEMNITE : "Indemnité forfaitaire pour frais de recouvrement : non applicable (client non professionnel)."],
  ];
  if (f.objet) notes.push(["AAI", f.objet]);
  if (f.notes) notes.push(["AAI", f.notes]);

  const moyenPaiement = e.iban
    ? `<ram:SpecifiedTradeSettlementPaymentMeans><ram:TypeCode>58</ram:TypeCode><ram:PayeePartyCreditorFinancialAccount><ram:IBANID>${echap(e.iban)}</ram:IBANID></ram:PayeePartyCreditorFinancialAccount></ram:SpecifiedTradeSettlementPaymentMeans>`
    : ""; // BG-16 facultatif ; un virement (30/58) sans compte est rejeté (CII-SR-470)

  const conditions = !avoir
    ? `<ram:SpecifiedTradePaymentTerms><ram:Description>${echap(conditionsPaiement(e.delai_paiement_jours, f.mode_reglement))}</ram:Description>${
        f.date_echeance ? `<ram:DueDateDateTime><udt:DateTimeString format="102">${date102(f.date_echeance)}</udt:DateTimeString></ram:DueDateDateTime>` : ""
      }</ram:SpecifiedTradePaymentTerms>`
    : "";

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">',
    "<rsm:ExchangedDocumentContext>",
    `<ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>${PROFIL_EN16931}</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter>`,
    "</rsm:ExchangedDocumentContext>",
    "<rsm:ExchangedDocument>",
    `<ram:ID>${echap(f.numero)}</ram:ID>`,
    `<ram:TypeCode>${avoir ? "381" : f.est_acompte ? "386" : "380"}</ram:TypeCode>`,
    `<ram:IssueDateTime><udt:DateTimeString format="102">${date102(f.date_emission)}</udt:DateTimeString></ram:IssueDateTime>`,
    ...notes.map(([code, texte]) => `<ram:IncludedNote><ram:Content>${echap(texte)}</ram:Content><ram:SubjectCode>${code}</ram:SubjectCode></ram:IncludedNote>`),
    "</rsm:ExchangedDocument>",
    "<rsm:SupplyChainTradeTransaction>",
    ...lignes,
    "<ram:ApplicableHeaderTradeAgreement>",
    partie("SellerTradeParty", {
      nom: e.raison_sociale, siren: e.siren, tva: e.tva_intra, fc: e.siren,
      adresse: e.adresse, cp: e.code_postal, ville: e.ville, pays: "FR", email: e.email,
    }),
    partie("BuyerTradeParty", {
      nom: c.nom, siren: c.siren, tva: c.tva_intra, adresse: c.adresse, cp: c.code_postal,
      ville: c.ville, pays: codePays(c.pays), email: c.email,
    }),
    "</ram:ApplicableHeaderTradeAgreement>",
    // BT-72 : date de livraison/prestation (date ISO saisie, sinon date d'émission)
    `<ram:ApplicableHeaderTradeDelivery>${
      regime === "ue_biens"
        ? `<ram:ShipToTradeParty><ram:Name>${echap(c.nom)}</ram:Name><ram:PostalTradeAddress>${c.code_postal ? `<ram:PostcodeCode>${echap(c.code_postal)}</ram:PostcodeCode>` : ""}${c.adresse ? `<ram:LineOne>${echap(c.adresse)}</ram:LineOne>` : ""}${c.ville ? `<ram:CityName>${echap(c.ville)}</ram:CityName>` : ""}<ram:CountryID>${codePays(c.pays)}</ram:CountryID></ram:PostalTradeAddress></ram:ShipToTradeParty>`
        : ""
    }<ram:ActualDeliverySupplyChainEvent><ram:OccurrenceDateTime><udt:DateTimeString format="102">${date102(
      /^\d{4}-\d{2}-\d{2}$/.test(f.date_prestation) ? f.date_prestation : f.date_emission,
    )}</udt:DateTimeString></ram:OccurrenceDateTime></ram:ActualDeliverySupplyChainEvent></ram:ApplicableHeaderTradeDelivery>`,
    "<ram:ApplicableHeaderTradeSettlement>",
    `<ram:PaymentReference>${echap(f.numero)}</ram:PaymentReference>`,
    "<ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>",
    moyenPaiement,
    ...taxes,
    conditions,
    "<ram:SpecifiedTradeSettlementHeaderMonetarySummation>",
    `<ram:LineTotalAmount>${montant(totalHt)}</ram:LineTotalAmount>`,
    `<ram:TaxBasisTotalAmount>${montant(totalHt)}</ram:TaxBasisTotalAmount>`,
    `<ram:TaxTotalAmount currencyID="EUR">${montant(totalTva)}</ram:TaxTotalAmount>`,
    `<ram:GrandTotalAmount>${montant(totalTtc)}</ram:GrandTotalAmount>`,
    prepaye > 0 ? `<ram:TotalPrepaidAmount>${montant(prepaye)}</ram:TotalPrepaidAmount>` : "",
    `<ram:DuePayableAmount>${montant(totalTtc - prepaye)}</ram:DuePayableAmount>`,
    "</ram:SpecifiedTradeSettlementHeaderMonetarySummation>",
    avoir && origine
      ? `<ram:InvoiceReferencedDocument><ram:IssuerAssignedID>${echap(origine.numero)}</ram:IssuerAssignedID><ram:FormattedIssueDateTime><qdt:DateTimeString format="102">${date102(origine.date_emission)}</qdt:DateTimeString></ram:FormattedIssueDateTime></ram:InvoiceReferencedDocument>`
      : "",
    "</ram:ApplicableHeaderTradeSettlement>",
    "</rsm:SupplyChainTradeTransaction>",
    "</rsm:CrossIndustryInvoice>",
  ].join("\n");
}
