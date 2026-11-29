import type { Facture, Paiement } from "./types";
import { arrondi2 } from "./format";

export type FactureAvecPaiements = Facture & { paiements: Pick<Paiement, "montant">[]; clients: { nom: string; email: string } | null };

export function resteDu(f: FactureAvecPaiements): number {
  if (f.statut !== "emise") return 0;
  return arrondi2(Number(f.total_ttc) - f.paiements.reduce((s, p) => s + Number(p.montant), 0));
}

export type EtatFacture = "brouillon" | "payee" | "partielle" | "en_retard" | "a_encaisser" | "avoir";

export function etatFacture(f: FactureAvecPaiements, aujourdhui: string): EtatFacture {
  if (f.statut === "brouillon") return "brouillon";
  if (f.type === "avoir") return "avoir";
  const reste = resteDu(f);
  if (reste <= 0) return "payee";
  if (f.date_echeance && f.date_echeance < aujourdhui) return "en_retard";
  return reste < Number(f.total_ttc) ? "partielle" : "a_encaisser";
}

export const LIBELLE_ETAT: Record<EtatFacture, string> = {
  brouillon: "Brouillon",
  payee: "Payée",
  partielle: "Partiellement payée",
  en_retard: "En retard",
  a_encaisser: "À encaisser",
  avoir: "Avoir",
};

export const COULEUR_ETAT: Record<EtatFacture, string> = {
  brouillon: "",
  payee: "border-succes text-succes",
  partielle: "border-accent text-accent",
  en_retard: "border-danger text-danger",
  a_encaisser: "border-accent text-accent",
  avoir: "",
};
