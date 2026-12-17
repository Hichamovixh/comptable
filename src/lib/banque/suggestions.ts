/** Suggestions de rapprochement et de catégorie. Module pur. */

export type OperationBancaire = {
  id: string;
  date_operation: string;
  libelle: string;
  montant: number;
  statut: "a_traiter" | "rapprochee" | "ignoree";
  paiement_id: string | null;
  depense_id: string | null;
  od_id: string | null;
  /** Compte bancaire du relevé */
  compte_bancaire_id?: string;
};

/** compte_bancaire_id : compte dont l'IBAN figure sur la facture (inconnu pour les factures antérieures : tout compte). */
export type FactureOuverte = { id: string; numero: string; client: string; reste: number; date_emission: string; echeance?: string | null; compte_bancaire_id?: string | null };

/** Facture payable sur le compte de l'opération : même compte que l'IBAN de la facture, ou compte inconnu. */
export function factureDuCompte(op: Pick<OperationBancaire, "compte_bancaire_id">, f: Pick<FactureOuverte, "compte_bancaire_id">): boolean {
  return !op.compte_bancaire_id || !f.compte_bancaire_id || op.compte_bancaire_id === f.compte_bancaire_id;
}
export type DepenseOuverte = { id: string; fournisseur: string; libelle: string; ttc: number; date_depense: string; compte: string };
export type Suggestion<T> = { cible: T; score: number; raisons: string[] };

const norm = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();

const STOP = new Set(["SAS", "SASU", "SARL", "EURL", "SA", "SCI", "LES", "DES", "DU", "DE", "LA", "LE", "ET", "FRANCE", "SOCIETE", "STE", "CB", "VIR", "SEPA", "PRLV", "CARTE"]);

function mots(s: string): string[] {
  return norm(s).split(" ").filter((m) => m.length >= 3 && !STOP.has(m));
}

const egal = (a: number, b: number) => Math.abs(a - b) < 0.005;

function joursEntre(a: string, b: string): number {
  return Math.abs(new Date(a).getTime() - new Date(b).getTime()) / 86_400_000;
}

export function suggererFactures(op: OperationBancaire, factures: FactureOuverte[]): Suggestion<FactureOuverte>[] {
  if (op.montant <= 0) return [];
  const lib = norm(op.libelle);
  const libCompact = lib.replace(/ /g, "");
  return factures
    .filter((f) => factureDuCompte(op, f))
    .map((f) => {
      let score = 0;
      const raisons: string[] = [];
      const num = norm(f.numero).replace(/ /g, "");
      if (num && libCompact.includes(num)) {
        score += 6;
        raisons.push("numéro dans le libellé");
      }
      if (egal(f.reste, op.montant)) {
        score += 4;
        raisons.push("montant exact");
      } else if (op.montant < f.reste) {
        score += 1;
        raisons.push("paiement partiel possible");
      }
      if (mots(f.client).some((m) => lib.includes(m))) {
        score += 2;
        raisons.push("client reconnu");
      }
      if (f.date_emission > op.date_operation) score -= 3;
      return { cible: f, score, raisons };
    })
    .filter((s) => s.score >= 3 && s.cible.reste + 0.005 >= op.montant)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}

export function suggererDepenses(op: OperationBancaire, depenses: DepenseOuverte[]): Suggestion<DepenseOuverte>[] {
  if (op.montant >= 0) return [];
  const lib = norm(op.libelle);
  return depenses
    .filter((d) => egal(d.ttc, -op.montant))
    .map((d) => {
      let score = 4;
      const raisons = ["montant exact"];
      if (mots(d.fournisseur).some((m) => lib.includes(m))) {
        score += 3;
        raisons.push("fournisseur reconnu");
      }
      if (joursEntre(d.date_depense, op.date_operation) <= 45) score += 1;
      return { cible: d, score, raisons };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}

/** Règles par mots-clés (repli quand l'historique ne suffit pas). */
const REGLES: [RegExp, string][] = [
  [/URSSAF|RETRAITE|PREVOYANCE|MUTUELLE/, "645000"],
  [/FRAIS|COMMISSION|COTIS(ATION)? CARTE|ABONNEMENT BANC|AGIOS|TENUE DE COMPTE/, "627000"],
  [/SNCF|UBER|BOLT|TAXI|AIR FRANCE|EASYJET|RATP|NAVIGO|PEAGE|TOTAL|ESSO|SHELL|BP |PARKING|BLABLA/, "625100"],
  [/HOTEL|AIRBNB|BOOKING/, "625600"],
  [/RESTAU|BRASSERIE|CAFE|DELIVEROO|UBER EATS|MCDO|BURGER/, "625700"],
  [/ORANGE|SFR|BOUYGUES|FREE MOBILE|FREE TELECOM|SOSH|RED BY|LA POSTE|COLISSIMO/, "626000"],
  [/OVH|GOOGLE|MICROSOFT|ADOBE|NOTION|GITHUB|VERCEL|SUPABASE|OPENAI|ANTHROPIC|SLACK|ZOOM|CANVA|DROPBOX|APPLE COM|AWS|SCALEWAY|HOSTINGER|IONOS|GANDI|O2SWITCH/, "651000"],
  [/AMAZON|FNAC|DARTY|LDLC|BOULANGER|IKEA|LEROY|CASTORAMA/, "606300"],
  [/BUREAU VALLEE|OFFICE DEPOT|PAPETERIE/, "606400"],
  [/ASSURANCE|AXA|HISCOX|ALLIANZ|MAAF|MACIF|GENERALI|MMA/, "616000"],
  [/LOYER|DOMICILIATION|SEDOMICILIER|KANDBAZ|REGUS|WEWORK|COWORKING/, "613200"],
  [/EXPERT COMPTABLE|AVOCAT|NOTAIRE|HONORAIRES/, "622600"],
  [/INFOGREFFE|GREFFE|INPI|LEGALSTART|LEGALPLACE/, "622700"],
  [/FORMATION|UDEMY|COURSERA|LIVRE|DOCUMENTATION/, "618000"],
  [/LINKEDIN|FACEBOOK|META|GOOGLE ADS|PUBLICITE/, "623000"],
  [/CFE|IMPOTS LOCAUX/, "635110"],
];

/** Catégorie probable : d'abord l'historique du fournisseur, puis les règles. */
export function devinerCompte(libelle: string, historique: { fournisseur: string; compte: string }[]): string | null {
  const lib = norm(libelle);
  for (const h of historique) {
    if (mots(h.fournisseur).some((m) => lib.includes(m))) return h.compte;
  }
  for (const [re, compte] of REGLES) if (re.test(lib)) return compte;
  return null;
}

/** Nom de fournisseur lisible depuis un libellé bancaire (« PRLV SEPA OVH SAS ... » → « OVH SAS »). */
export function devinerFournisseur(libelle: string): string {
  const nettoye = libelle
    .replace(/^(PRLV( SEPA)?|PRELEVEMENT( SEPA)?|CB|CARTE( X?\d{4})?|PAIEMENT( CB| PAR CARTE)?|VIR(EMENT)?( SEPA)?( EMIS| RECU)?( VERS| DE)?|ACHAT CB)\s+/i, "")
    .replace(/\s+\d{2}[/.]\d{2}([/.]\d{2,4})?.*$/, "")
    .replace(/\s+(FACT|REF|ECH|MDT|ID)[:\s].*$/i, "")
    .trim();
  return (nettoye || libelle).slice(0, 60);
}

/** Rapprochements sans ambiguïté (numéro + montant exact, une seule candidate). */
export function rapprochementsCertains(ops: OperationBancaire[], factures: FactureOuverte[]): { op: string; facture: string }[] {
  const pris = new Set<string>();
  const res: { op: string; facture: string }[] = [];
  for (const op of ops) {
    if (op.statut !== "a_traiter" || op.montant <= 0) continue;
    const s = suggererFactures(op, factures.filter((f) => !pris.has(f.id)));
    const sures = s.filter((x) => x.raisons.includes("montant exact") && x.raisons.includes("numéro dans le libellé"));
    if (sures.length === 1) {
      pris.add(sures[0].cible.id);
      res.push({ op: op.id, facture: sures[0].cible.id });
    }
  }
  return res;
}
