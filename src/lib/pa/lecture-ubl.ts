/**
 * Lecture d'une facture reçue au format UBL 2.1 (Invoice ou CreditNote, syntaxe EN 16931, ex. Peppol
 * BIS Billing 3.0). Même parseur XML défensif que le CII (pas de DTD ni d'entité externe, taille et
 * profondeur bornées, préfixes d'espaces de noms ignorés) et même structure de sortie (FactureCII),
 * pour que la réception, l'affichage et l'acceptation ne dépendent pas du format. Module pur.
 *
 * Correspondance EN 16931 → UBL utilisée (termes métier BT-…) :
 *   BT-1 cbc:ID · BT-2 cbc:IssueDate · BT-3 cbc:InvoiceTypeCode / cbc:CreditNoteTypeCode · BT-5
 *   cbc:DocumentCurrencyCode · BT-6 cbc:TaxCurrencyCode · BT-9 cbc:DueDate (ou PaymentMeans/PaymentDueDate)
 *   · BT-25 BillingReference/InvoiceDocumentReference/cbc:ID · BT-27 PartyLegalEntity/RegistrationName
 *   · BT-30 PartyLegalEntity/CompanyID · BT-31 PartyTaxScheme/CompanyID (TaxScheme VAT) · BT-34 EndpointID
 *   · BT-109 TaxExclusiveAmount · BT-110/111 TaxTotal/TaxAmount (devise de facture / devise de TVA)
 *   · BT-112 TaxInclusiveAmount · BT-115 PayableAmount · BG-23 TaxSubtotal · BG-25 InvoiceLine/CreditNoteLine.
 */
import {
  alertesCommunes,
  chemin,
  enfant,
  ErreurLectureCII,
  LIGNES_MAX,
  montant,
  nombre,
  parserXml,
  texte,
  tous,
  tauxVersEuro,
  type ChangeExplicite,
  type FactureCII,
  type NoeudXml,
  type PartieCII,
} from "./lecture-cii";

/** Date UBL (AAAA-MM-JJ, éventuellement suivie d'un fuseau) → AAAA-MM-JJ, ou null. */
function dateUBL(n: NoeudXml | undefined): string | null {
  const t = texte(n, 30);
  const m = /^(\d{4}-\d{2}-\d{2})(?:Z|[+-]\d{2}:\d{2})?$/.exec(t);
  if (!m) return null;
  const d = new Date(`${m[1]}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === m[1] ? m[1] : null;
}

/** SIREN tiré d'un identifiant : SIREN (schéma 0002), SIRET (0009) ou identifiant commençant par 9 chiffres. */
function sirenDepuis(n: NoeudXml | undefined): string {
  if (!n) return "";
  const v = texte(n, 40).replace(/\s/g, "");
  const schema = n.attributs.schemeID ?? "";
  if (/^\d{9}$/.test(v)) return v;
  if (/^\d{14}$/.test(v) && (schema === "0009" || schema === "")) return v.slice(0, 9);
  // Adresse électronique de l'annuaire français (schéma 0225) : « SIREN » ou « SIREN_suffixe »
  const prefixe = /^(\d{9})(?:[_-].*)?$/.exec(v);
  return prefixe && (schema === "0225" || schema === "0002") ? prefixe[1] : "";
}

function partie(conteneur: NoeudXml | undefined): PartieCII {
  const p = enfant(conteneur, "Party");
  const legal = enfant(p, "PartyLegalEntity");
  const tvaNoeud = tous(p, "PartyTaxScheme").find((t) => texte(chemin(t, "TaxScheme", "ID"), 10).toUpperCase() === "VAT");
  const candidats = [
    enfant(legal, "CompanyID"),
    ...tous(p, "PartyIdentification").map((i) => enfant(i, "ID")),
    enfant(p, "EndpointID"),
  ];
  const siren = candidats.map(sirenDepuis).find((s) => s) ?? "";
  return {
    nom: texte(enfant(legal, "RegistrationName"), 200) || texte(chemin(p, "PartyName", "Name"), 200),
    siren,
    tva: texte(enfant(tvaNoeud, "CompanyID"), 20).replace(/\s/g, "").toUpperCase(),
    adresseElectronique: texte(enfant(p, "EndpointID"), 100),
  };
}

/** Lit une facture ou un avoir UBL 2.1 ; lève ErreurLectureCII si le document n'est pas exploitable. */
export function lireFactureUBL(xml: string): FactureCII {
  return lireFactureUBLArbre(parserXml(xml));
}

/** Lecture UBL depuis l'arbre XML déjà analysé. */
export function lireFactureUBLArbre(racine: NoeudXml): FactureCII {
  if (racine.nom !== "Invoice" && racine.nom !== "CreditNote") {
    throw new ErreurLectureCII("Ce document n'est pas une facture UBL (Invoice ou CreditNote)");
  }
  const avoir = racine.nom === "CreditNote";

  const numero = texte(enfant(racine, "ID"), 100);
  if (!numero) throw new ErreurLectureCII("Numéro de facture absent (BT-1)");
  const fournisseur = partie(enfant(racine, "AccountingSupplierParty"));
  if (!fournisseur.nom) throw new ErreurLectureCII("Nom du fournisseur absent (BT-27)");
  const client = partie(enfant(racine, "AccountingCustomerParty"));
  const devise = texte(enfant(racine, "DocumentCurrencyCode"), 3).toUpperCase() || "EUR";
  const codeType = texte(enfant(racine, avoir ? "CreditNoteTypeCode" : "InvoiceTypeCode"), 3);
  const typeDocument = /^\d{3}$/.test(codeType) ? codeType : avoir ? "381" : "380";

  // TaxTotal : un dans la devise de la facture (avec la ventilation), un éventuel dans la devise de TVA (BT-111)
  const taxTotals = tous(racine, "TaxTotal");
  const enDevise = (t: NoeudXml) => (enfant(t, "TaxAmount")?.attributs.currencyID ?? devise).toUpperCase() === devise;
  const totalPrincipal = taxTotals.find((t) => enDevise(t) && tous(t, "TaxSubtotal").length > 0) ?? taxTotals.find(enDevise) ?? taxTotals[0];
  const ventilation = tous(totalPrincipal, "TaxSubtotal").slice(0, 50).map((t) => ({
    categorie: texte(chemin(t, "TaxCategory", "ID"), 4),
    taux: nombre(chemin(t, "TaxCategory", "Percent")) ?? 0,
    base: montant(enfant(t, "TaxableAmount")) ?? 0,
    tva: montant(enfant(t, "TaxAmount")) ?? 0,
  }));

  const sommes = enfant(racine, "LegalMonetaryTotal");
  const totalHt = montant(enfant(sommes, "TaxExclusiveAmount"));
  const totalTva = montant(enfant(totalPrincipal, "TaxAmount")) ?? (ventilation.length ? Math.round(ventilation.reduce((s, v) => s + v.tva, 0) * 100) / 100 : null);
  const totalTtc = montant(enfant(sommes, "TaxInclusiveAmount"));
  const netAPayer = montant(enfant(sommes, "PayableAmount"));

  const lignesXml = tous(racine, avoir ? "CreditNoteLine" : "InvoiceLine");
  const lignes = lignesXml.slice(0, LIGNES_MAX).map((l) => ({
    designation: texte(chemin(l, "Item", "Name"), 300) || texte(chemin(l, "Item", "Description"), 300) || "Ligne sans désignation",
    quantite: nombre(enfant(l, avoir ? "CreditedQuantity" : "InvoicedQuantity")),
    prixUnitaire: montant(chemin(l, "Price", "PriceAmount")),
    totalHt: montant(enfant(l, "LineExtensionAmount")),
    taux: nombre(chemin(l, "Item", "ClassifiedTaxCategory", "Percent")),
  }));

  // Devise : taux explicite (TaxExchangeRate, sinon PricingExchangeRate), ou rapport BT-111 / BT-110
  const explicites: ChangeExplicite[] = [...tous(racine, "TaxExchangeRate"), ...tous(racine, "PricingExchangeRate")].map((c) => {
    const brut = nombre(enfant(c, "CalculationRate")) ?? 0;
    const division = texte(enfant(c, "MathematicOperatorCode"), 10).toLowerCase() === "divide";
    return {
      source: texte(enfant(c, "SourceCurrencyCode"), 3).toUpperCase(),
      cible: texte(enfant(c, "TargetCurrencyCode"), 3).toUpperCase(),
      taux: division ? (brut > 0 ? 1 / brut : 0) : brut,
    };
  });
  const totalEur = devise !== "EUR" ? taxTotals.find((t) => (enfant(t, "TaxAmount")?.attributs.currencyID ?? "").toUpperCase() === "EUR") : undefined;
  const tauxChange = tauxVersEuro(devise, explicites, montant(enfant(totalEur, "TaxAmount")), totalTva);

  const factureOrigine = texte(chemin(racine, "BillingReference", "InvoiceDocumentReference", "ID"), 100) || null;
  const echeance = dateUBL(enfant(racine, "DueDate")) ?? dateUBL(chemin(racine, "PaymentMeans", "PaymentDueDate"));

  const sansAlertes = {
    numero,
    typeDocument,
    dateEmission: dateUBL(enfant(racine, "IssueDate")),
    dateEcheance: echeance,
    devise,
    fournisseur,
    client,
    totalHt,
    totalTva,
    totalTtc,
    netAPayer,
    ventilation,
    lignes,
    tauxChange,
    factureOrigine,
  };
  return { ...sansAlertes, alertes: alertesCommunes(sansAlertes, lignesXml.length) };
}
