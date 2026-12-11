"use client";

import { createContext, use, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { Ligne, TauxTva } from "@/lib/types";

export type LigneEdition = { cle: number; designation: string; quantite: string; unite: string; prix: string; taux: TauxTva };

type Valeur = {
  lignes: LigneEdition[];
  setLignes: Dispatch<SetStateAction<LigneEdition[]>>;
  remplacer: (l: Ligne[]) => void;
  nouvelleLigne: () => LigneEdition;
  franchise: boolean;
  /** Régime TVA du client choisi : hors « france », TVA forcée à 0 % avec mention légale. */
  regime: string;
  setRegime: (r: string) => void;
};

const Contexte = createContext<Valeur | null>(null);
let compteur = 0;

export function versEdition(l: Ligne): LigneEdition {
  return { cle: ++compteur, designation: l.designation, quantite: String(l.quantite), unite: l.unite, prix: String(l.prix_unitaire_ht), taux: l.taux_tva };
}

/** Partage les lignes entre le choix du client (reprise) et l'éditeur de lignes. */
export function DocumentContexte({ initiales, franchise, children }: { initiales: Ligne[]; franchise: boolean; children: ReactNode }) {
  const nouvelleLigne = (): LigneEdition => ({ cle: ++compteur, designation: "", quantite: "1", unite: "", prix: "", taux: franchise ? 0 : 20 });
  const [lignes, setLignes] = useState<LigneEdition[]>(() => (initiales.length ? initiales.map(versEdition) : [nouvelleLigne()]));
  const remplacer = (l: Ligne[]) => setLignes(l.length ? l.map(versEdition) : [nouvelleLigne()]);
  const [regime, setRegime] = useState("france");
  return <Contexte value={{ lignes, setLignes, remplacer, nouvelleLigne, franchise, regime, setRegime }}>{children}</Contexte>;
}

export function useDocument(): Valeur {
  const v = use(Contexte);
  if (!v) throw new Error("useDocument hors de DocumentContexte");
  return v;
}
