/** Types communs des déclarations préparées (module pur, sans dépendance serveur). */
import type { Formulaire } from "./correspondance";

export type PeriodeDecl = { debut: string; fin: string; libelle: string };

/** Origine d'un montant : compte (et pièces) dont il provient. */
export type Source = { compte: string; libelle: string; montant: number; pieces?: string[] };

export type LigneDeclaration = {
  cle: string;
  ligne: string;
  case: string | null;
  libelle: string;
  /** Base hors taxe (lignes de TVA par taux), sinon null. */
  base: number | null;
  montant: number;
  sources: Source[];
  /** Montant saisi (réintégration manuelle, paramètre), pas calculé depuis les écritures. */
  saisi?: boolean;
  /** Ligne de total ou de résultat (mise en évidence). */
  total?: boolean;
};

export type Cadre = { titre: string; lignes: LigneDeclaration[] };

export type NiveauControle = "ok" | "info" | "alerte" | "erreur";
export type Controle = { niveau: NiveauControle; message: string };

export type Declaration = {
  formulaire: Formulaire;
  cerfa: string;
  titre: string;
  millesime: number;
  /** Faux si la correspondance du millésime n'existe pas (celle d'un millésime antérieur est utilisée). */
  correspondanceExacte: boolean;
  periode: PeriodeDecl;
  cadres: Cadre[];
  controles: Controle[];
};

/** Solde de compte (fonction SQL soldes). */
export type Solde = { compte_num: string; debit: number; credit: number };

/** Mouvement agrégé par compte et journal (fonction SQL mouvements_comptes). */
export type Mouvement = { compte_num: string; journal_code: string; debit: number; credit: number };
