/**
 * Calcul des données d'e-reporting à partir des factures émises, des encaissements et des achats
 * auprès de fournisseurs étrangers. Module pur (testable hors Next.js) : le chargement des données
 * est fait par service.ts, la transmission par la couche plateforme agréée (src/lib/pa).
 *
 * Champ (principes publics de la réforme ; périmètre exact à valider, voir regles.ts) :
 *  - facture électronique (hors e-reporting) : ventes à des professionnels français identifiés
 *    par leur SIREN (transmises en Factur-X par la plateforme) ;
 *  - transactions : ventes aux particuliers (agrégées par jour, nature, catégorie et taux de TVA),
 *    ventes à des clients professionnels établis hors de France (détail par facture) et achats
 *    auprès de fournisseurs étrangers (détail par pièce) ;
 *  - paiements : encaissements des prestations de services vendues à des particuliers avec TVA
 *    française exigible à l'encaissement (agrégés par jour et taux). Les encaissements des ventes
 *    domestiques entre professionnels passent par le statut « encaissée » du cycle de vie.
 *
 * Le format produit (« compta-ereporting/1 ») est le format INTERNE de l'application : la
 * traduction vers le format attendu par la plateforme partenaire est faite dans
 * src/lib/pa/partenaire.ts (requeteDepotEReporting).
 */
import { createHash } from "node:crypto";
import { codePays } from "../facturx/cii";
import { arrondi2 } from "../format";
import { categorieRegime, type RegimeClient } from "../tva-internationale";
import type { PeriodeER } from "./periodes";
import { PAIEMENTS_EN_FRANCHISE, type FluxEReporting, type RegimeTvaEntreprise } from "./regles";

export const FORMAT_EREPORTING = "compta-ereporting/1";

// ---------------------------------------------------------------------
// Données sources
// ---------------------------------------------------------------------
export type VentilationSource = { taux: number; base_ht: number; tva: number };

export type ClientSource = {
  nom: string;
  est_professionnel: boolean;
  siren: string;
  tva_intra: string;
  pays: string;
  regime_tva: RegimeClient;
};

export type FactureSource = {
  id: string;
  numero: string;
  type: "facture" | "avoir";
  est_acompte: boolean;
  date_emission: string;
  nature: "services" | "biens" | "mixte";
  total_ht: number;
  total_tva: number;
  total_ttc: number;
  ventilation: VentilationSource[];
  client: ClientSource;
};

export type PaiementSource = { id: string; date: string; montant: number; facture: FactureSource };

export type AchatSource = {
  id: string;
  date: string;
  reference: string;
  fournisseur: string;
  pays: string;
  origine: "ue" | "hors_ue";
  tva_fournisseur: string;
  total_ht: number;
  total_tva: number;
};

export type Declarant = { siren: string; tva_intra: string; regime_tva: RegimeTvaEntreprise; tva_sur_debits: boolean };

// ---------------------------------------------------------------------
// Données produites
// ---------------------------------------------------------------------
export type AgregatVentesB2C = {
  date: string;
  nature: "services" | "biens" | "mixte";
  categorie_tva: string;
  taux: number;
  base_ht: number;
  tva: number;
  nb_documents: number;
};

export type VenteInternationale = {
  categorie: "b2b_ue" | "b2b_hors_ue";
  numero: string;
  date: string;
  type_document: "380" | "381" | "386";
  nature: "services" | "biens" | "mixte";
  client: { nom: string; pays: string; tva: string };
  devise: "EUR";
  total_ht: number;
  total_tva: number;
  total_ttc: number;
  ventilation: { categorie_tva: string; taux: number; base_ht: number; tva: number }[];
};

export type AchatInternational = {
  categorie: "achat_ue" | "achat_hors_ue";
  reference: string;
  date: string;
  fournisseur: { nom: string; pays: string; tva: string };
  devise: "EUR";
  total_ht: number;
  total_tva: number;
};

export type AgregatEncaissementsB2C = { date: string; taux: number; montant_encaisse: number; base_ht: number; tva: number; nb_paiements: number };

export type Totaux = { nb_operations: number; montant_ht: number; montant_tva: number };

type Entete = {
  format: typeof FORMAT_EREPORTING;
  periode: { debut: string; fin: string; frequence: string };
  declarant: { siren: string; tva: string; regime_tva: RegimeTvaEntreprise; tva_sur_debits: boolean };
  totaux: Totaux;
  alertes: string[];
};

export type DonneesTransactions = Entete & {
  flux: "transactions";
  ventes_b2c: AgregatVentesB2C[];
  ventes_international: VenteInternationale[];
  achats_international: AchatInternational[];
};

export type DonneesPaiements = Entete & { flux: "paiements"; encaissements_b2c: AgregatEncaissementsB2C[] };

export type DonneesEReporting = DonneesTransactions | DonneesPaiements;

// ---------------------------------------------------------------------
// Classement d'une vente
// ---------------------------------------------------------------------
export type CategorieVente = "facture_electronique" | "b2c" | "b2b_ue" | "b2b_hors_ue";

export const LIBELLES_CATEGORIE: Record<CategorieVente | "achat_ue" | "achat_hors_ue", string> = {
  facture_electronique: "Facture électronique (professionnel français)",
  b2c: "Vente à un particulier",
  b2b_ue: "Vente à un professionnel de l'UE",
  b2b_hors_ue: "Vente à un client hors UE",
  achat_ue: "Achat auprès d'un fournisseur de l'UE",
  achat_hors_ue: "Achat auprès d'un fournisseur hors UE",
};

/** Catégorie d'une vente selon le client figé à l'émission ; `alerte` si le classement est incertain. */
export function classerVente(c: ClientSource): { categorie: CategorieVente; alerte?: string } {
  if (c.regime_tva === "ue_services" || c.regime_tva === "ue_biens") return { categorie: "b2b_ue" };
  if (c.regime_tva === "hors_ue") return { categorie: c.est_professionnel ? "b2b_hors_ue" : "b2c" };
  if (!c.est_professionnel) return { categorie: "b2c" };
  if (/^\d{9}$/.test(c.siren.replace(/\s/g, ""))) return { categorie: "facture_electronique" };
  return {
    categorie: "b2c",
    alerte: `Client professionnel « ${c.nom.slice(0, 60)} » sans SIREN : déclaré comme vente à un particulier (renseignez son SIREN s'il est établi en France)`,
  };
}

/** Code pays ISO du client : préfixe de son numéro de TVA intracommunautaire, sinon son pays. */
export function paysClient(c: Pick<ClientSource, "tva_intra" | "pays">): string {
  const prefixe = c.tva_intra.replace(/\s/g, "").slice(0, 2).toUpperCase();
  if (/^[A-Z]{2}$/.test(prefixe)) return prefixe === "EL" ? "GR" : prefixe;
  return codePays(c.pays);
}

function categorieTva(taux: number, declarant: Declarant, regime: RegimeClient): string {
  if (declarant.regime_tva === "franchise") return "E";
  const intl = categorieRegime(regime);
  if (intl) return intl.code;
  return taux > 0 ? "S" : "E";
}

function typeDocument(f: FactureSource): "380" | "381" | "386" {
  return f.type === "avoir" ? "381" : f.est_acompte ? "386" : "380";
}

function signe(f: FactureSource): 1 | -1 {
  return f.type === "avoir" ? -1 : 1;
}

function ventilationOuDefaut(f: FactureSource): VentilationSource[] {
  if (f.ventilation.length) return f.ventilation;
  return [{ taux: f.total_ht ? arrondi2((f.total_tva / f.total_ht) * 100) : 0, base_ht: f.total_ht, tva: f.total_tva }];
}

function entete(periode: PeriodeER, declarant: Declarant): Omit<Entete, "totaux" | "alertes"> {
  return {
    format: FORMAT_EREPORTING,
    periode: { debut: periode.debut, fin: periode.fin, frequence: periode.frequence },
    declarant: { siren: declarant.siren, tva: declarant.tva_intra, regime_tva: declarant.regime_tva, tva_sur_debits: declarant.tva_sur_debits },
  };
}

function dansPeriode(date: string, p: PeriodeER): boolean {
  return date >= p.debut && date <= p.fin;
}

// ---------------------------------------------------------------------
// Flux « transactions »
// ---------------------------------------------------------------------
export function calculerTransactions(periode: PeriodeER, declarant: Declarant, factures: FactureSource[], achats: AchatSource[]): DonneesTransactions {
  const alertes = new Set<string>();
  const agregats = new Map<string, AgregatVentesB2C & { documents: Set<string> }>();
  const international: VenteInternationale[] = [];

  for (const f of [...factures].sort((a, b) => a.date_emission.localeCompare(b.date_emission) || a.numero.localeCompare(b.numero))) {
    if (!dansPeriode(f.date_emission, periode)) continue;
    const { categorie, alerte } = classerVente(f.client);
    if (alerte) alertes.add(alerte);
    if (categorie === "facture_electronique") continue;
    const s = signe(f);
    if (categorie === "b2c") {
      for (const v of ventilationOuDefaut(f)) {
        const cat = categorieTva(v.taux, declarant, f.client.regime_tva);
        const cle = `${f.date_emission}|${f.nature}|${cat}|${v.taux}`;
        const a = agregats.get(cle) ?? { date: f.date_emission, nature: f.nature, categorie_tva: cat, taux: v.taux, base_ht: 0, tva: 0, nb_documents: 0, documents: new Set<string>() };
        a.base_ht = arrondi2(a.base_ht + s * v.base_ht);
        a.tva = arrondi2(a.tva + s * v.tva);
        a.documents.add(f.id);
        a.nb_documents = a.documents.size;
        agregats.set(cle, a);
      }
      continue;
    }
    const pays = paysClient(f.client);
    if (categorie === "b2b_ue" && !f.client.tva_intra.trim()) alertes.add(`Facture ${f.numero} : client de l'UE sans numéro de TVA intracommunautaire`);
    international.push({
      categorie,
      numero: f.numero,
      date: f.date_emission,
      type_document: typeDocument(f),
      nature: f.nature,
      client: { nom: f.client.nom.slice(0, 200), pays, tva: f.client.tva_intra.replace(/\s/g, "").toUpperCase() },
      devise: "EUR",
      total_ht: arrondi2(f.total_ht),
      total_tva: arrondi2(f.total_tva),
      total_ttc: arrondi2(f.total_ttc),
      ventilation: ventilationOuDefaut(f).map((v) => ({
        categorie_tva: categorieTva(v.taux, declarant, f.client.regime_tva),
        taux: v.taux,
        base_ht: arrondi2(v.base_ht),
        tva: arrondi2(v.tva),
      })),
    });
  }

  const achatsIntl: AchatInternational[] = [...achats]
    .filter((a) => dansPeriode(a.date, periode))
    .sort((a, b) => a.date.localeCompare(b.date) || a.reference.localeCompare(b.reference) || a.id.localeCompare(b.id))
    .map((a) => ({
      categorie: a.origine === "ue" ? ("achat_ue" as const) : ("achat_hors_ue" as const),
      reference: a.reference.slice(0, 100),
      date: a.date,
      fournisseur: { nom: a.fournisseur.slice(0, 200), pays: a.pays, tva: a.tva_fournisseur },
      devise: "EUR" as const,
      total_ht: arrondi2(a.total_ht),
      total_tva: arrondi2(a.total_tva),
    }));
  for (const a of achatsIntl) {
    if (a.categorie === "achat_ue" && !a.fournisseur.tva) alertes.add(`Achat ${a.reference} : fournisseur de l'UE sans numéro de TVA intracommunautaire`);
  }

  const ventes_b2c = [...agregats.values()]
    .map((a): AgregatVentesB2C => ({ date: a.date, nature: a.nature, categorie_tva: a.categorie_tva, taux: a.taux, base_ht: a.base_ht, tva: a.tva, nb_documents: a.nb_documents }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.nature.localeCompare(b.nature) || a.categorie_tva.localeCompare(b.categorie_tva) || a.taux - b.taux);
  const documentsB2C = new Set([...agregats.values()].flatMap((a) => [...a.documents]));
  const signeVente = (v: VenteInternationale) => (v.type_document === "381" ? -1 : 1);
  const totaux: Totaux = {
    nb_operations: documentsB2C.size + international.length + achatsIntl.length,
    montant_ht: arrondi2(
      ventes_b2c.reduce((s, a) => s + a.base_ht, 0) + international.reduce((s, v) => s + signeVente(v) * v.total_ht, 0) + achatsIntl.reduce((s, a) => s + a.total_ht, 0),
    ),
    montant_tva: arrondi2(
      ventes_b2c.reduce((s, a) => s + a.tva, 0) + international.reduce((s, v) => s + signeVente(v) * v.total_tva, 0) + achatsIntl.reduce((s, a) => s + a.total_tva, 0),
    ),
  };
  return {
    ...entete(periode, declarant),
    flux: "transactions",
    ventes_b2c,
    ventes_international: international,
    achats_international: achatsIntl,
    totaux,
    alertes: [...alertes].sort(),
  };
}

// ---------------------------------------------------------------------
// Flux « paiements »
// ---------------------------------------------------------------------
/** Vrai si l'encaissement de cette facture relève des données de paiement de l'e-reporting. */
export function paiementConcerne(f: FactureSource, declarant: Declarant): boolean {
  if (declarant.tva_sur_debits) return false;
  if (declarant.regime_tva === "franchise" && !PAIEMENTS_EN_FRANCHISE) return false;
  if (f.nature === "biens") return false;
  if (f.client.regime_tva !== "france") return false;
  return classerVente(f.client).categorie === "b2c";
}

export function calculerPaiements(periode: PeriodeER, declarant: Declarant, paiements: PaiementSource[]): DonneesPaiements {
  const alertes = new Set<string>();
  const agregats = new Map<string, AgregatEncaissementsB2C>();
  let nb = 0;
  for (const p of [...paiements].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))) {
    if (!dansPeriode(p.date, periode) || !paiementConcerne(p.facture, declarant)) continue;
    const f = p.facture;
    if (!(f.total_ttc > 0)) {
      alertes.add(`Facture ${f.numero} : total nul, encaissement non ventilé`);
      continue;
    }
    if (f.nature === "mixte") alertes.add(`Facture ${f.numero} (biens et services) : encaissement déclaré en totalité comme prestation de services, à vérifier`);
    nb++;
    const s = signe(f);
    const ventilation = ventilationOuDefaut(f);
    // Prorata de chaque taux ; le dernier taux reçoit le reste (somme exacte au centime)
    let resteBase = arrondi2((p.montant * f.total_ht) / f.total_ttc);
    let resteTva = arrondi2(p.montant - resteBase);
    const touches = new Set<string>();
    ventilation.forEach((v, i) => {
      const dernier = i === ventilation.length - 1;
      const base = dernier ? resteBase : arrondi2((v.base_ht * p.montant) / f.total_ttc);
      const tva = dernier ? resteTva : arrondi2((v.tva * p.montant) / f.total_ttc);
      resteBase = arrondi2(resteBase - base);
      resteTva = arrondi2(resteTva - tva);
      const cle = `${p.date}|${v.taux}`;
      const a = agregats.get(cle) ?? { date: p.date, taux: v.taux, montant_encaisse: 0, base_ht: 0, tva: 0, nb_paiements: 0 };
      a.base_ht = arrondi2(a.base_ht + s * base);
      a.tva = arrondi2(a.tva + s * tva);
      a.montant_encaisse = arrondi2(a.base_ht + a.tva);
      agregats.set(cle, a);
      touches.add(cle);
    });
    for (const cle of touches) {
      const a = agregats.get(cle);
      if (a) a.nb_paiements++;
    }
  }
  const encaissements_b2c = [...agregats.values()].sort((a, b) => a.date.localeCompare(b.date) || a.taux - b.taux);
  return {
    ...entete(periode, declarant),
    flux: "paiements",
    encaissements_b2c,
    totaux: {
      nb_operations: nb,
      montant_ht: arrondi2(encaissements_b2c.reduce((s, a) => s + a.base_ht, 0)),
      montant_tva: arrondi2(encaissements_b2c.reduce((s, a) => s + a.tva, 0)),
    },
    alertes: [...alertes].sort(),
  };
}

export function calculer(
  flux: FluxEReporting,
  periode: PeriodeER,
  declarant: Declarant,
  sources: { factures: FactureSource[]; paiements: PaiementSource[]; achats: AchatSource[] },
): DonneesEReporting {
  return flux === "transactions" ? calculerTransactions(periode, declarant, sources.factures, sources.achats) : calculerPaiements(periode, declarant, sources.paiements);
}

// ---------------------------------------------------------------------
// Empreinte (détection d'une modification après transmission)
// ---------------------------------------------------------------------
function stable(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stable);
  if (v && typeof v === "object") {
    return Object.fromEntries(
      Object.keys(v as Record<string, unknown>)
        .sort()
        .map((k) => [k, stable((v as Record<string, unknown>)[k])]),
    );
  }
  return v;
}

/** SHA-256 hexadécimal du JSON canonique (clés triées) des données. */
export function empreinte(d: DonneesEReporting): string {
  return createHash("sha256").update(JSON.stringify(stable(d))).digest("hex");
}
