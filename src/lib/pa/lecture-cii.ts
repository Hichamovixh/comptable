/**
 * Lecture d'une facture reçue au format XML CII (UN/CEFACT CrossIndustryInvoice, profils Factur-X
 * MINIMUM à EXTENDED) : parseur XML minimal et défensif (pas de DTD ni d'entité externe, taille et
 * profondeur bornées), insensible aux préfixes d'espaces de noms. Module pur.
 */

export const TAILLE_MAX_XML = 5 * 1024 * 1024;
const PROFONDEUR_MAX = 64;
const NOEUDS_MAX = 200_000;
export const LIGNES_MAX = 500;

export type NoeudXml = { nom: string; attributs: Record<string, string>; enfants: NoeudXml[]; texte: string };

export class ErreurLectureCII extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ErreurLectureCII";
  }
}

const ENTITES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

function decoderEntites(s: string): string {
  if (!s.includes("&")) return s;
  return s.replace(/&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|[a-zA-Z]+);/g, (tout, e: string) => {
    if (e.startsWith("#x") || e.startsWith("#X")) {
      const n = parseInt(e.slice(2), 16);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
    }
    if (e.startsWith("#")) {
      const n = parseInt(e.slice(1), 10);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
    }
    return ENTITES[e] ?? tout;
  });
}

/** Nom local (sans préfixe d'espace de noms). */
function local(nom: string): string {
  const i = nom.indexOf(":");
  return i >= 0 ? nom.slice(i + 1) : nom;
}

/** Arbre XML d'un document ; lève ErreurLectureCII si le document est invalide ou dangereux. */
export function parserXml(source: string): NoeudXml {
  if (source.length > TAILLE_MAX_XML) throw new ErreurLectureCII("XML trop volumineux");
  const xml = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new ErreurLectureCII("XML refusé : DTD et entités interdites");

  const racineVirtuelle: NoeudXml = { nom: "#document", attributs: {}, enfants: [], texte: "" };
  const pile: { noeud: NoeudXml; brut: string }[] = [{ noeud: racineVirtuelle, brut: "" }];
  let i = 0;
  let noeuds = 0;
  while (i < xml.length) {
    const lt = xml.indexOf("<", i);
    const sommet = pile[pile.length - 1].noeud;
    if (lt < 0) {
      if (xml.slice(i).trim() && pile.length > 1) sommet.texte += decoderEntites(xml.slice(i));
      break;
    }
    if (lt > i && pile.length > 1) sommet.texte += decoderEntites(xml.slice(i, lt));
    if (xml.startsWith("<?", lt)) {
      const fin = xml.indexOf("?>", lt + 2);
      if (fin < 0) throw new ErreurLectureCII("XML invalide : instruction non terminée");
      i = fin + 2;
    } else if (xml.startsWith("<!--", lt)) {
      const fin = xml.indexOf("-->", lt + 4);
      if (fin < 0) throw new ErreurLectureCII("XML invalide : commentaire non terminé");
      i = fin + 3;
    } else if (xml.startsWith("<![CDATA[", lt)) {
      const fin = xml.indexOf("]]>", lt + 9);
      if (fin < 0) throw new ErreurLectureCII("XML invalide : section CDATA non terminée");
      if (pile.length > 1) sommet.texte += xml.slice(lt + 9, fin);
      i = fin + 3;
    } else if (xml.startsWith("</", lt)) {
      const fin = xml.indexOf(">", lt + 2);
      if (fin < 0) throw new ErreurLectureCII("XML invalide : balise fermante non terminée");
      const nom = xml.slice(lt + 2, fin).trim();
      const ouvert = pile.pop();
      if (!ouvert || pile.length === 0 || ouvert.brut !== nom) {
        throw new ErreurLectureCII(`XML invalide : balise fermante inattendue </${nom.slice(0, 50)}>`);
      }
      i = fin + 1;
    } else if (xml.startsWith("<!", lt)) {
      throw new ErreurLectureCII("XML invalide : déclaration non prise en charge");
    } else {
      // Balise ouvrante : fin au premier « > » hors valeur d'attribut
      let j = lt + 1;
      let guillemet: string | null = null;
      while (j < xml.length) {
        const c = xml[j];
        if (guillemet) {
          if (c === guillemet) guillemet = null;
        } else if (c === '"' || c === "'") {
          guillemet = c;
        } else if (c === ">") {
          break;
        }
        j++;
      }
      if (j >= xml.length) throw new ErreurLectureCII("XML invalide : balise non terminée");
      let contenu = xml.slice(lt + 1, j);
      const autoFermante = contenu.endsWith("/");
      if (autoFermante) contenu = contenu.slice(0, -1);
      const m = /^([A-Za-z_][\w.:-]*)/.exec(contenu);
      if (!m) throw new ErreurLectureCII("XML invalide : nom de balise");
      const brut = m[1];
      const attributs: Record<string, string> = {};
      const reAttr = /([A-Za-z_][\w.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
      const reste = contenu.slice(brut.length);
      let a: RegExpExecArray | null;
      while ((a = reAttr.exec(reste))) attributs[local(a[1])] = decoderEntites(a[2] ?? a[3] ?? "");
      const noeud: NoeudXml = { nom: local(brut), attributs, enfants: [], texte: "" };
      if (++noeuds > NOEUDS_MAX) throw new ErreurLectureCII("XML trop complexe");
      if (pile.length === 1 && racineVirtuelle.enfants.length > 0) throw new ErreurLectureCII("XML invalide : plusieurs racines");
      sommet.enfants.push(noeud);
      if (!autoFermante) {
        if (pile.length > PROFONDEUR_MAX) throw new ErreurLectureCII("XML trop profond");
        pile.push({ noeud, brut });
      }
      i = j + 1;
    }
  }
  if (pile.length !== 1) throw new ErreurLectureCII("XML invalide : document incomplet");
  const racine = racineVirtuelle.enfants[0];
  if (!racine) throw new ErreurLectureCII("XML vide");
  return racine;
}

// ---------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------
export function enfant(n: NoeudXml | undefined, nom: string): NoeudXml | undefined {
  return n?.enfants.find((e) => e.nom === nom);
}

export function tous(n: NoeudXml | undefined, nom: string): NoeudXml[] {
  return n ? n.enfants.filter((e) => e.nom === nom) : [];
}

export function chemin(n: NoeudXml | undefined, ...noms: string[]): NoeudXml | undefined {
  let c = n;
  for (const nom of noms) c = enfant(c, nom);
  return c;
}

export function texte(n: NoeudXml | undefined, max = 500): string {
  return (n?.texte ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

export function montant(n: NoeudXml | undefined): number | null {
  const t = texte(n, 40);
  if (!/^[+-]?\d{1,13}(\.\d{1,6})?$/.test(t)) return null;
  return Math.round(Number(t) * 100) / 100;
}

export function nombre(n: NoeudXml | undefined): number | null {
  const t = texte(n, 40);
  return /^[+-]?\d{1,13}(\.\d{1,6})?$/.test(t) ? Number(t) : null;
}

/** Date CII (format 102 : AAAAMMJJ) → AAAA-MM-JJ, ou null. */
function dateCII(n: NoeudXml | undefined): string | null {
  const d = enfant(n, "DateTimeString");
  const t = texte(d, 20);
  const format = d?.attributs.format ?? "102";
  if (format !== "102" || !/^\d{8}$/.test(t)) return null;
  const iso = `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null;
}

// ---------------------------------------------------------------------
// Extraction des données de la facture
// ---------------------------------------------------------------------
export type PartieCII = { nom: string; siren: string; tva: string; adresseElectronique: string };

export type FactureCII = {
  numero: string;
  typeDocument: string;
  dateEmission: string | null;
  dateEcheance: string | null;
  devise: string;
  fournisseur: PartieCII;
  client: PartieCII;
  totalHt: number | null;
  totalTva: number | null;
  totalTtc: number | null;
  netAPayer: number | null;
  ventilation: { categorie: string; taux: number; base: number; tva: number }[];
  lignes: { designation: string; quantite: number | null; prixUnitaire: number | null; totalHt: number | null; taux: number | null }[];
  /** Taux de conversion vers l'euro (1 unité de la devise = tauxChange €), si la facture le fournit ; null en euros. */
  tauxChange: number | null;
  /** Numéro de la facture d'origine (BT-25), surtout pour un avoir ; null s'il est absent. */
  factureOrigine: string | null;
  alertes: string[];
};

export type ChangeExplicite = { source: string; cible: string; taux: number };

/**
 * Taux de conversion vers l'euro (1 unité de `devise` = résultat en €), dans l'ordre :
 *  1. un taux explicite de la facture (devise → EUR, ou EUR → devise inversé) ;
 *  2. le rapport entre le total de TVA exprimé en euros (BT-111, devise de TVA) et le total de TVA
 *     dans la devise de la facture (BT-110), quand les deux sont présents et non nuls.
 * Null si la facture est en euros ou si aucun taux plausible n'est disponible (saisie à l'acceptation).
 */
export function tauxVersEuro(devise: string, explicites: ChangeExplicite[], tvaEur: number | null, tvaDevise: number | null): number | null {
  if (devise === "EUR") return null;
  const plausible = (t: number) => Number.isFinite(t) && t > 0 && t < 100_000;
  for (const c of explicites) {
    if (!(c.taux > 0)) continue;
    if (c.source === devise && c.cible === "EUR") {
      const t = Math.round(c.taux * 1e8) / 1e8;
      if (plausible(t)) return t;
    }
    if (c.source === "EUR" && c.cible === devise) {
      const t = Math.round((1 / c.taux) * 1e8) / 1e8;
      if (plausible(t)) return t;
    }
  }
  if (tvaEur !== null && tvaDevise !== null && tvaEur > 0 && tvaDevise > 0) {
    const t = Math.round((tvaEur / tvaDevise) * 1e6) / 1e6;
    if (plausible(t)) return t;
  }
  return null;
}

/** Alertes communes aux formats CII et UBL (cohérence des totaux, données manquantes, devise). */
export function alertesCommunes(f: Omit<FactureCII, "alertes">, nbLignes: number): string[] {
  const alertes: string[] = [];
  if (nbLignes > LIGNES_MAX) alertes.push(`Facture de ${nbLignes} lignes : seules les ${LIGNES_MAX} premières sont affichées`);
  if (f.totalHt === null || f.totalTtc === null) alertes.push("Montants totaux absents ou illisibles");
  if (f.totalHt !== null && f.totalTva !== null && f.totalTtc !== null && Math.abs(f.totalHt + f.totalTva - f.totalTtc) > 0.01) {
    alertes.push(`Totaux incohérents : HT ${f.totalHt.toFixed(2)} + TVA ${f.totalTva.toFixed(2)} ≠ TTC ${f.totalTtc.toFixed(2)}`);
  }
  if (f.ventilation.length && f.totalTva !== null) {
    const somme = Math.round(f.ventilation.reduce((s, v) => s + v.tva, 0) * 100) / 100;
    if (Math.abs(somme - f.totalTva) > 0.01) alertes.push("Ventilation de la TVA incohérente avec le total de TVA");
  }
  if (!f.dateEmission) alertes.push("Date d'émission absente ou illisible");
  // Fournisseur étranger identifié par son numéro de TVA : pas de SIREN attendu
  if (!f.fournisseur.siren && (!f.fournisseur.tva || f.fournisseur.tva.startsWith("FR"))) alertes.push("SIREN du fournisseur absent");
  if (f.devise !== "EUR") {
    alertes.push(
      f.tauxChange !== null
        ? `Facture en ${f.devise} : convertie en euros au taux fourni (1 ${f.devise} = ${f.tauxChange} €)`
        : `Facture en ${f.devise} sans taux de change : taux à indiquer à l'acceptation`,
    );
  }
  if (f.typeDocument === "381" && !f.factureOrigine) alertes.push("Avoir sans référence à la facture d'origine");
  return alertes;
}

function partie(n: NoeudXml | undefined): PartieCII {
  const legal = chemin(n, "SpecifiedLegalOrganization", "ID");
  let siren = texte(legal, 20).replace(/\s/g, "");
  if (!/^\d{9}$/.test(siren)) {
    // SIRET (schéma 0009) ou identifiant global : les 9 premiers chiffres
    const global = tous(n, "GlobalID").map((g) => texte(g, 20).replace(/\s/g, "")).find((g) => /^\d{9}(\d{5})?$/.test(g));
    siren = /^\d{9}/.test(siren) ? siren.slice(0, 9) : global ? global.slice(0, 9) : "";
  }
  const tvaNoeud = tous(n, "SpecifiedTaxRegistration")
    .map((r) => enfant(r, "ID"))
    .find((id) => (id?.attributs.schemeID ?? "") === "VA");
  return {
    nom: texte(enfant(n, "Name"), 200),
    siren,
    tva: texte(tvaNoeud, 20).replace(/\s/g, "").toUpperCase(),
    adresseElectronique: texte(chemin(n, "URIUniversalCommunication", "URIID"), 100),
  };
}

/** Lit une facture CII ; lève ErreurLectureCII si le document n'est pas une facture CII exploitable. */
export function lireFactureCII(xml: string): FactureCII {
  const racine = parserXml(xml);
  if (racine.nom === "Invoice" || racine.nom === "CreditNote") {
    throw new ErreurLectureCII("Document UBL : à lire avec lireFactureUBL (ou lireFactureXml, qui reconnaît les deux formats)");
  }
  return lireFactureCIIArbre(racine);
}

/** Lecture CII depuis l'arbre XML déjà analysé. */
export function lireFactureCIIArbre(racine: NoeudXml): FactureCII {
  if (racine.nom !== "CrossIndustryInvoice") throw new ErreurLectureCII("Ce document n'est pas une facture CII (CrossIndustryInvoice)");

  const doc = enfant(racine, "ExchangedDocument");
  const tx = enfant(racine, "SupplyChainTradeTransaction");
  const accord = enfant(tx, "ApplicableHeaderTradeAgreement");
  const reglement = enfant(tx, "ApplicableHeaderTradeSettlement");
  const sommes = enfant(reglement, "SpecifiedTradeSettlementHeaderMonetarySummation");

  const numero = texte(enfant(doc, "ID"), 100);
  if (!numero) throw new ErreurLectureCII("Numéro de facture absent (BT-1)");
  const fournisseur = partie(enfant(accord, "SellerTradeParty"));
  if (!fournisseur.nom) throw new ErreurLectureCII("Nom du fournisseur absent (BT-27)");
  const client = partie(enfant(accord, "BuyerTradeParty"));
  const devise = texte(enfant(reglement, "InvoiceCurrencyCode"), 3).toUpperCase() || "EUR";
  const typeDocument = texte(enfant(doc, "TypeCode"), 3) || "380";

  // Plusieurs TaxTotalAmount possibles (devise de facture et devise de comptabilisation de la TVA)
  const totauxTva = tous(sommes, "TaxTotalAmount");
  const tvaNoeud =
    totauxTva.find((t) => (t.attributs.currencyID ?? devise).toUpperCase() === devise) ?? (devise === "EUR" ? totauxTva[0] : undefined);

  const ventilation = tous(reglement, "ApplicableTradeTax").slice(0, 50).map((t) => ({
    categorie: texte(enfant(t, "CategoryCode"), 4),
    taux: nombre(enfant(t, "RateApplicablePercent")) ?? 0,
    base: montant(enfant(t, "BasisAmount")) ?? 0,
    tva: montant(enfant(t, "CalculatedAmount")) ?? 0,
  }));

  const lignesXml = tous(tx, "IncludedSupplyChainTradeLineItem");
  const lignes = lignesXml.slice(0, LIGNES_MAX).map((l) => ({
    designation: texte(chemin(l, "SpecifiedTradeProduct", "Name"), 300) || "Ligne sans désignation",
    quantite: nombre(chemin(l, "SpecifiedLineTradeDelivery", "BilledQuantity")),
    prixUnitaire: montant(chemin(l, "SpecifiedLineTradeAgreement", "NetPriceProductTradePrice", "ChargeAmount")),
    totalHt: montant(chemin(l, "SpecifiedLineTradeSettlement", "SpecifiedTradeSettlementLineMonetarySummation", "LineTotalAmount")),
    taux: nombre(chemin(l, "SpecifiedLineTradeSettlement", "ApplicableTradeTax", "RateApplicablePercent")),
  }));

  const totalHt = montant(enfant(sommes, "TaxBasisTotalAmount"));
  const totalTva = montant(tvaNoeud) ?? (ventilation.length ? Math.round(ventilation.reduce((s, v) => s + v.tva, 0) * 100) / 100 : null);
  const totalTtc = montant(enfant(sommes, "GrandTotalAmount"));
  const netAPayer = montant(enfant(sommes, "DuePayableAmount"));

  const dateEmission = dateCII(enfant(doc, "IssueDateTime"));
  // Devise : taux explicite (Factur-X EXTENDED) ou total de TVA en euros (BT-111)
  const explicites: ChangeExplicite[] = [
    ...tous(reglement, "TaxApplicableTradeCurrencyExchange"),
    ...tous(reglement, "ApplicableTradeCurrencyExchange"),
  ].map((c) => ({
    source: texte(enfant(c, "SourceCurrencyCode"), 3).toUpperCase(),
    cible: texte(enfant(c, "TargetCurrencyCode"), 3).toUpperCase(),
    taux: nombre(enfant(c, "ConversionRate")) ?? 0,
  }));
  const tvaEurNoeud = devise !== "EUR" ? totauxTva.find((t) => (t.attributs.currencyID ?? "").toUpperCase() === "EUR") : undefined;
  const tauxChange = tauxVersEuro(devise, explicites, montant(tvaEurNoeud), totalTva);
  const factureOrigine = texte(chemin(reglement, "InvoiceReferencedDocument", "IssuerAssignedID"), 100) || null;

  const sansAlertes = {
    numero,
    typeDocument,
    dateEmission,
    dateEcheance: dateCII(chemin(reglement, "SpecifiedTradePaymentTerms", "DueDateDateTime")),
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
/** Données attendues par la fonction SQL _pa_enregistrer_facture_recue. */
export function donneesFactureRecue(f: FactureCII): Record<string, unknown> {
  return {
    fournisseur_nom: f.fournisseur.nom,
    fournisseur_siren: f.fournisseur.siren,
    fournisseur_tva: f.fournisseur.tva,
    numero: f.numero,
    type_document: f.typeDocument,
    date_emission: f.dateEmission,
    date_echeance: f.dateEcheance,
    devise: f.devise,
    total_ht: f.totalHt,
    total_tva: f.totalTva,
    total_ttc: f.totalTtc,
    ventilation_tva: f.ventilation.map((v) => ({ categorie: v.categorie, taux: v.taux, base_ht: v.base, tva: v.tva })),
    lignes: f.lignes.map((l) => ({ designation: l.designation, quantite: l.quantite, prix_unitaire_ht: l.prixUnitaire, total_ht: l.totalHt, taux_tva: l.taux })),
    taux_change: f.tauxChange,
    facture_origine_numero: f.factureOrigine ?? "",
    alertes: f.alertes,
  };
}
