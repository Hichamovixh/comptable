import type { Facture, Paiement } from "./types";
import { arrondi2 } from "./format";

/** Avoirs rattachés à une facture (relation facture_origine_id), embarqués dans les requêtes. */
export type AvoirLie = { total_ttc: number; statut: string };

export type FactureAvecPaiements = Facture & {
  paiements: Pick<Paiement, "montant">[];
  clients: { nom: string; email: string } | null;
  /** Embarqués par « avoirs:factures!facture_origine_id(total_ttc, statut) » ; absents sinon. */
  avoirs?: AvoirLie[] | null;
};

/** Total TTC des avoirs émis sur une facture : ils réduisent la créance client comme un encaissement. */
export function totalAvoirs(avoirs: AvoirLie[] | null | undefined): number {
  return arrondi2((avoirs ?? []).filter((a) => a.statut === "emise").reduce((s, a) => s + Number(a.total_ttc), 0));
}

export function resteDu(f: FactureAvecPaiements): number {
  if (f.statut !== "emise" || f.type !== "facture") return 0;
  return arrondi2(Number(f.total_ttc) - f.paiements.reduce((s, p) => s + Number(p.montant), 0) - totalAvoirs(f.avoirs));
}

export type EtatFacture = "brouillon" | "payee" | "creditee" | "partielle" | "en_retard" | "a_encaisser" | "avoir";

export function etatFacture(f: FactureAvecPaiements, aujourdhui: string): EtatFacture {
  if (f.statut === "brouillon") return "brouillon";
  if (f.type === "avoir") return "avoir";
  const reste = resteDu(f);
  if (reste <= 0) return totalAvoirs(f.avoirs) >= Number(f.total_ttc) - 0.005 ? "creditee" : "payee";
  if (f.date_echeance && f.date_echeance < aujourdhui) return "en_retard";
  return reste < Number(f.total_ttc) ? "partielle" : "a_encaisser";
}

export const LIBELLE_ETAT: Record<EtatFacture, string> = {
  brouillon: "Brouillon",
  payee: "Payée",
  creditee: "Annulée par avoir",
  partielle: "Partiellement payée",
  en_retard: "En retard",
  a_encaisser: "À encaisser",
  avoir: "Avoir",
};

export const COULEUR_ETAT: Record<EtatFacture, string> = {
  brouillon: "",
  payee: "border-succes text-succes",
  creditee: "",
  partielle: "border-accent text-accent",
  en_retard: "border-danger text-danger",
  a_encaisser: "border-accent text-accent",
  avoir: "",
};
