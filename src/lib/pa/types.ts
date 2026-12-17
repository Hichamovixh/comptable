/**
 * Facture électronique : types communs de la couche d'abstraction « plateforme agréée » (PA).
 * Module pur (sans dépendance serveur) : testable hors Next.js. Les points d'entrée serveur
 * (configuration, transmission, réception) sont dans index.ts, transmission.ts et reception.ts.
 */

/**
 * Statuts normés du cycle de vie d'une facture émise (codes de la réforme entre parenthèses).
 * « a_deposer » est local : la transmission est demandée mais le dépôt n'a pas encore été accepté.
 */
export const STATUTS_PA = [
  "a_deposer",
  "deposee",
  "emise",
  "recue",
  "mise_a_disposition",
  "prise_en_charge",
  "approuvee",
  "approuvee_partiellement",
  "en_litige",
  "suspendue",
  "completee",
  "refusee",
  "paiement_transmis",
  "encaissee",
  "rejetee",
] as const;

export type StatutPA = (typeof STATUTS_PA)[number];

export const LIBELLES_STATUT_PA: Record<StatutPA, string> = {
  a_deposer: "À déposer",
  deposee: "Déposée",
  emise: "Émise par la plateforme",
  recue: "Reçue par la plateforme du client",
  mise_a_disposition: "Mise à disposition du client",
  prise_en_charge: "Prise en charge par le client",
  approuvee: "Approuvée",
  approuvee_partiellement: "Approuvée partiellement",
  en_litige: "En litige",
  suspendue: "Suspendue",
  completee: "Complétée",
  refusee: "Refusée par le client",
  paiement_transmis: "Paiement transmis",
  encaissee: "Encaissée",
  rejetee: "Rejetée par la plateforme",
};

/** Codes du cycle de vie (spécifications externes de la réforme, à vérifier sur la version en vigueur). */
export const CODES_STATUT_PA: Partial<Record<StatutPA, number>> = {
  deposee: 200,
  emise: 201,
  recue: 202,
  mise_a_disposition: 203,
  prise_en_charge: 204,
  approuvee: 205,
  approuvee_partiellement: 206,
  en_litige: 207,
  suspendue: 208,
  completee: 209,
  refusee: 210,
  paiement_transmis: 211,
  encaissee: 212,
  rejetee: 213,
};

/** Statuts après lesquels le statut courant n'évolue plus (l'historique continue d'être tenu). */
export const STATUTS_FINAUX_PA: readonly StatutPA[] = ["refusee", "rejetee", "encaissee"];

export function estStatutPA(v: unknown): v is StatutPA {
  return typeof v === "string" && (STATUTS_PA as readonly string[]).includes(v);
}

export function statutFinal(s: StatutPA): boolean {
  return STATUTS_FINAUX_PA.includes(s);
}

/** Statut correspondant à un code numérique du cycle de vie (200 → deposee…), sinon null. */
export function statutDepuisCode(code: number): StatutPA | null {
  const trouve = (Object.entries(CODES_STATUT_PA) as [StatutPA, number][]).find(([, c]) => c === code);
  return trouve ? trouve[0] : null;
}

export type TypeDocument = "380" | "381" | "386";

export type DepotFacture = {
  /** Clé d'idempotence (identifiant de la transmission) : un dépôt rejoué ne crée pas de doublon. */
  idempotence: string;
  numero: string;
  typeDocument: TypeDocument;
  dateEmission: string;
  montantTtc: number;
  emetteur: { siren: string; nom: string };
  destinataire: { siren: string; adresse: string; nom: string };
  fichier: { contenu: Buffer; nom: string; type: "application/pdf" };
};

export type ResultatDepot = { identifiant: string; statut: StatutPA; le: string };

export type EvenementStatut = { statut: StatutPA; le: string; message?: string; evenement?: string };

export type EtatTransmission = { statut: StatutPA; le: string; message?: string; historique: EvenementStatut[] };

export type Destinataire = { siren: string; nom: string; adresse: string; plateforme?: string };

export type TypeFichierRecu = "application/pdf" | "application/xml";

export type FichierRecu = { contenu: Buffer; type: TypeFichierRecu; nom: string };

// ---------------------------------------------------------------------
// E-reporting (données de transaction et de paiement transmises à l'administration par la PA)
// ---------------------------------------------------------------------
export const STATUTS_EREPORTING = ["deposee", "acceptee", "rejetee"] as const;
export type StatutEReporting = (typeof STATUTS_EREPORTING)[number];

export const LIBELLES_STATUT_EREPORTING: Record<StatutEReporting | "a_transmettre", string> = {
  a_transmettre: "À transmettre",
  deposee: "Déposée",
  acceptee: "Acceptée",
  rejetee: "Rejetée",
};

export function estStatutEReporting(v: unknown): v is StatutEReporting {
  return typeof v === "string" && (STATUTS_EREPORTING as readonly string[]).includes(v);
}

export type DepotEReporting = {
  /** Clé d'idempotence (identifiant de la déclaration) : un dépôt rejoué ne crée pas de doublon. */
  idempotence: string;
  flux: "transactions" | "paiements";
  periode: { debut: string; fin: string };
  /** 1 pour la déclaration initiale ; au-delà, rectification ou renvoi après rejet. */
  version: number;
  /** Identifiant attribué par la PA à la version remplacée (rectification), s'il existe. */
  remplace?: string;
  declarant: { siren: string; nom: string };
  /** Données au format interne « compta-ereporting/1 » (src/lib/ereporting/calcul.ts). */
  donnees: Record<string, unknown>;
};

export type EvenementEReporting = { statut: StatutEReporting; le: string; message?: string };

export type ResultatDepotEReporting = { identifiant: string; statut: StatutEReporting; le: string };

export type EtatEReporting = { statut: StatutEReporting; le: string; message?: string; historique: EvenementEReporting[] };

export type EvenementWebhook =
  | { type: "statut"; id: string; identifiant: string; statut: StatutPA; le: string; message?: string }
  | { type: "statut_ereporting"; id: string; identifiant: string; statut: StatutEReporting; le: string; message?: string }
  | { type: "facture_recue"; id: string; identifiant: string; destinataire: string; fichier: FichierRecu | null }
  | { type: "ignore"; id: string; raison: string };

export type NatureErreurPA =
  | "configuration"
  | "authentification"
  | "validation"
  | "introuvable"
  | "conflit"
  | "limite"
  | "indisponible"
  | "delai"
  | "reseau"
  | "reponse"
  | "signature";

/**
 * Erreur traduite pour l'utilisateur. `definitive` : la PA a refusé la demande (un nouvel essai à
 * l'identique échouerait) ; sinon l'erreur est technique et l'opération peut être retentée.
 * Le message ne contient jamais de secret ni d'en-tête d'authentification.
 */
export class ErreurPA extends Error {
  readonly nature: NatureErreurPA;
  readonly definitive: boolean;
  readonly statutHttp?: number;

  constructor(message: string, nature: NatureErreurPA, definitive: boolean, statutHttp?: number) {
    super(message);
    this.name = "ErreurPA";
    this.nature = nature;
    this.definitive = definitive;
    this.statutHttp = statutHttp;
  }
}

export type ReponseFactureRecue = "approuvee" | "refusee";

/** Contrat commun aux fournisseurs : simulateur (développement, CI) et client HTTP du partenaire. */
export interface FournisseurPA {
  /** Identifiant technique stocké en base (minuscules, ex. « simulateur », « iopole »). */
  readonly nom: string;
  /** Nom affiché à l'utilisateur. */
  readonly libelle: string;
  /** Vrai si aucune facture n'est réellement transmise (simulateur). */
  readonly simulation: boolean;

  /** Dépose une facture émise (Factur-X) ; renvoie l'identifiant attribué par la PA et le premier statut. */
  deposerFacture(depot: DepotFacture): Promise<ResultatDepot>;
  /** Statut courant et historique connus de la PA. */
  consulterStatut(identifiant: string): Promise<EtatTransmission>;
  /** Annuaire : destinataire raccordé pour ce SIREN, ou null s'il n'y figure pas. */
  rechercherDestinataire(siren: string): Promise<Destinataire | null>;
  /** Vérifie signature et horodatage d'un webhook ; lève ErreurPA (« signature ») sinon. */
  verifierWebhook(corps: string, entetes: Headers, maintenant: Date): void;
  /** Traduit le corps d'un webhook (déjà vérifié) en événement normalisé. */
  interpreterWebhook(corps: string): EvenementWebhook;
  /** Fichier d'une facture reçue (quand le webhook ne le contient pas). */
  telechargerFactureRecue(identifiant: string): Promise<FichierRecu>;
  /** Transmet au fournisseur la décision sur une facture reçue (statuts « approuvée » / « refusée »). */
  repondreFactureRecue(identifiant: string, reponse: ReponseFactureRecue, motif?: string): Promise<void>;
  /** Déclare l'encaissement d'une facture émise (statut « encaissée », obligatoire pour les services). */
  declarerEncaissement(identifiant: string, encaissement: { date: string; montant: number }): Promise<EvenementStatut>;
  /** Dépose une déclaration d'e-reporting (transactions ou paiements d'une période). */
  deposerEReporting(depot: DepotEReporting): Promise<ResultatDepotEReporting>;
  /** Statut courant et historique d'une déclaration d'e-reporting. */
  consulterEReporting(identifiant: string): Promise<EtatEReporting>;
}
