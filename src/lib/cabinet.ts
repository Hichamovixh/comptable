/**
 * Espace cabinet : synthèse multi-entreprises pour l'expert-comptable (ou le dirigeant de plusieurs sociétés).
 * Logique pure (sans accès à la base) : normalisation des lignes de cabinet_synthese(), état de clôture,
 * points d'attention, tri et filtres.
 */
import type { RegimeTva, Role } from "./types";

/** Ligne renvoyée par la fonction SQL cabinet_synthese() (montants numeric → number). */
export type LigneCabinet = {
  entreprise_id: string;
  raison_sociale: string;
  siren: string;
  forme_juridique: string;
  role: Role;
  regime_tva: RegimeTva;
  regime_fiscal: "is" | "ir";
  abonnement_valide: boolean;
  exercice_debut: string;
  exercice_fin: string;
  ca_ht: number;
  resultat: number;
  operations_a_traiter: number;
  depenses_sans_justificatif: number;
  factures_brouillon: number;
  tva_debut: string | null;
  tva_fin: string | null;
  tva_collectee: number | null;
  tva_deductible: number | null;
  precedent_debut: string | null;
  precedent_fin: string | null;
  derniere_cloture: string | null;
  derniere_activite: string | null;
};

const nb = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const nbOuNull = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const date = (v: unknown) => (typeof v === "string" && v ? v.slice(0, 10) : null);

/** PostgREST renvoie les numeric en chaîne ou en nombre selon la précision : on normalise. */
export function normaliserLigne(brut: Record<string, unknown>): LigneCabinet {
  return {
    entreprise_id: String(brut.entreprise_id),
    raison_sociale: String(brut.raison_sociale ?? ""),
    siren: String(brut.siren ?? ""),
    forme_juridique: String(brut.forme_juridique ?? ""),
    role: (brut.role as Role) ?? "membre",
    regime_tva: (brut.regime_tva as RegimeTva) ?? "reel_simplifie",
    regime_fiscal: brut.regime_fiscal === "ir" ? "ir" : "is",
    abonnement_valide: brut.abonnement_valide !== false,
    exercice_debut: date(brut.exercice_debut) ?? "",
    exercice_fin: date(brut.exercice_fin) ?? "",
    ca_ht: nb(brut.ca_ht),
    resultat: nb(brut.resultat),
    operations_a_traiter: nb(brut.operations_a_traiter),
    depenses_sans_justificatif: nb(brut.depenses_sans_justificatif),
    factures_brouillon: nb(brut.factures_brouillon),
    tva_debut: date(brut.tva_debut),
    tva_fin: date(brut.tva_fin),
    tva_collectee: nbOuNull(brut.tva_collectee),
    tva_deductible: nbOuNull(brut.tva_deductible),
    precedent_debut: date(brut.precedent_debut),
    precedent_fin: date(brut.precedent_fin),
    derniere_cloture: date(brut.derniere_cloture),
    derniere_activite: typeof brut.derniere_activite === "string" ? brut.derniere_activite : null,
  };
}

/** L'espace cabinet s'affiche dès qu'on suit plusieurs entreprises, ou au moins une en tant qu'expert-comptable. */
export function accesCabinet(adhesions: { role: Role }[]): boolean {
  return adhesions.length >= 2 || adhesions.some((a) => a.role === "comptable");
}

export type EtatCloture = "cloture" | "a_cloturer" | "aucun";

/** État de clôture du dernier exercice terminé (l'exercice précédant l'exercice en cours). */
export function etatCloture(l: Pick<LigneCabinet, "precedent_fin" | "derniere_cloture">): EtatCloture {
  if (!l.precedent_fin) return "aucun";
  return l.derniere_cloture && l.derniere_cloture >= l.precedent_fin ? "cloture" : "a_cloturer";
}

/** TVA nette de la période en cours (collectée − déductible) ; null en franchise. */
export function tvaNette(l: Pick<LigneCabinet, "tva_collectee" | "tva_deductible">): number | null {
  if (l.tva_collectee === null) return null;
  return Math.round((l.tva_collectee - (l.tva_deductible ?? 0)) * 100) / 100;
}

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** « mars 2026 » (réel normal, CA3 mensuelle), « année 2026 » (réel simplifié, CA12), « Franchise ». */
export function libellePeriodeTva(l: Pick<LigneCabinet, "tva_debut" | "tva_fin">): string {
  if (!l.tva_debut || !l.tva_fin) return "Franchise";
  const a = l.tva_debut.slice(0, 4);
  if (l.tva_debut.slice(5) === "01-01" && l.tva_fin.slice(5) === "12-31") return `année ${a}`;
  return `${MOIS[Number(l.tva_debut.slice(5, 7)) - 1]} ${a}`;
}

/** « Exercice 2026 » ou « Exercice 2025-26 » (exercice décalé). */
export function libelleExercice(debut: string, fin: string): string {
  if (!debut || !fin) return "Exercice";
  return `Exercice ${debut.slice(0, 4)}${fin.slice(0, 4) !== debut.slice(0, 4) ? `-${fin.slice(2, 4)}` : ""}`;
}

/** Nombre de points à traiter (pièces manquantes, opérations, brouillons, clôture en retard). */
export function pointsAttention(l: LigneCabinet): number {
  return l.operations_a_traiter + l.depenses_sans_justificatif + l.factures_brouillon + (etatCloture(l) === "a_cloturer" ? 1 : 0);
}

/** Lien d'export FEC d'une entreprise donnée (vérifié côté serveur par l'appartenance). */
export function urlFec(entrepriseId: string, debut: string, fin: string): string {
  const p = new URLSearchParams({ entreprise: entrepriseId, debut, fin });
  return `/api/fec?${p.toString()}`;
}

/** « il y a 3 jours », « aujourd'hui », « jamais ». */
export function anciennete(iso: string | null, maintenant = new Date()): string {
  if (!iso) return "aucune";
  const jours = Math.floor((maintenant.getTime() - new Date(iso).getTime()) / 86_400_000);
  if (jours <= 0) return "aujourd'hui";
  if (jours === 1) return "hier";
  if (jours < 31) return `il y a ${jours} jours`;
  if (jours < 365) return `il y a ${Math.floor(jours / 30.4)} mois`;
  const ans = Math.floor(jours / 365);
  return `il y a ${ans} an${ans > 1 ? "s" : ""}`;
}

export const CLES_TRI = ["nom", "attention", "ca", "resultat", "tva", "activite"] as const;
export type CleTri = (typeof CLES_TRI)[number];
export type Sens = "asc" | "desc";

const valeurTri: Record<CleTri, (l: LigneCabinet) => number | string> = {
  nom: (l) => l.raison_sociale.toLocaleLowerCase("fr"),
  attention: pointsAttention,
  ca: (l) => l.ca_ht,
  resultat: (l) => l.resultat,
  tva: (l) => tvaNette(l) ?? Number.NEGATIVE_INFINITY,
  activite: (l) => (l.derniere_activite ? new Date(l.derniere_activite).getTime() : 0),
};

/** Sens naturel d'une colonne : alphabétique pour le nom, décroissant pour les nombres. */
export function sensParDefaut(cle: CleTri): Sens {
  return cle === "nom" ? "asc" : "desc";
}

export function trier(lignes: LigneCabinet[], cle: CleTri, sens: Sens = sensParDefaut(cle)): LigneCabinet[] {
  const v = valeurTri[cle];
  const k = sens === "asc" ? 1 : -1;
  return [...lignes].sort((a, b) => {
    const x = v(a), y = v(b);
    const c = typeof x === "string" && typeof y === "string" ? x.localeCompare(y, "fr") : Number(x) - Number(y);
    // à égalité : ordre alphabétique stable
    return c !== 0 ? c * k : a.raison_sociale.localeCompare(b.raison_sociale, "fr");
  });
}

export type Filtre = "toutes" | "a_traiter" | "a_cloturer" | "comptable";

export const FILTRES: { valeur: Filtre; libelle: string }[] = [
  { valeur: "toutes", libelle: "Toutes" },
  { valeur: "a_traiter", libelle: "Avec points à traiter" },
  { valeur: "a_cloturer", libelle: "Exercice à clôturer" },
  { valeur: "comptable", libelle: "Dossiers clients (expert-comptable)" },
];

/** Recherche sur la raison sociale ou le SIREN (espaces ignorés), puis filtre. */
export function filtrer(lignes: LigneCabinet[], recherche: string, filtre: Filtre): LigneCabinet[] {
  const q = recherche.trim().toLocaleLowerCase("fr");
  const qSiren = q.replace(/\s/g, "");
  return lignes.filter((l) => {
    if (q && !l.raison_sociale.toLocaleLowerCase("fr").includes(q) && !(qSiren && l.siren.includes(qSiren))) return false;
    if (filtre === "a_traiter") return pointsAttention(l) > 0;
    if (filtre === "a_cloturer") return etatCloture(l) === "a_cloturer";
    if (filtre === "comptable") return l.role === "comptable";
    return true;
  });
}

/** Totaux du portefeuille affiché. */
export function totaux(lignes: LigneCabinet[]) {
  return {
    entreprises: lignes.length,
    aTraiter: lignes.filter((l) => pointsAttention(l) > 0).length,
    aCloturer: lignes.filter((l) => etatCloture(l) === "a_cloturer").length,
    sansJustificatif: lignes.reduce((t, l) => t + l.depenses_sans_justificatif, 0),
    operations: lignes.reduce((t, l) => t + l.operations_a_traiter, 0),
  };
}
