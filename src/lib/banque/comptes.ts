/** Comptes bancaires de l'entreprise : affichage, contrôles et reconnaissance du compte d'un relevé. Module pur. */
import { ibanValide } from "../epc";
import type { CompteBancaire } from "../types";
import type { IdentifiantCompte } from "./releve";

/** « FR7630006000011234567890189 » → « FR76 3000 6000 0112 3456 7890 189 ». */
export function formaterIban(iban: string): string {
  return iban.replace(/\s/g, "").toUpperCase().replace(/(.{4})(?=.)/g, "$1 ");
}

/** IBAN masqué pour les listes (« FR76 •••• 0189 »). */
export function ibanCourt(iban: string): string {
  const s = iban.replace(/\s/g, "").toUpperCase();
  return s.length > 8 ? `${s.slice(0, 4)} •••• ${s.slice(-4)}` : s;
}

export function bicValide(bic: string): boolean {
  const s = bic.replace(/\s/g, "").toUpperCase();
  return s === "" || /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(s);
}

/** Contrôle de saisie (le serveur refait les mêmes contrôles) : message d'erreur ou null. */
export function erreurCoordonnees(libelle: string, iban: string, bic: string): string | null {
  if (!libelle.trim()) return "Libellé du compte requis (ex. « Compte courant Qonto »)";
  if (libelle.trim().length > 80) return "Libellé du compte : 80 caractères maximum";
  if (iban.trim() && !ibanValide(iban)) return "IBAN invalide : vérifiez sa saisie (clé de contrôle incorrecte)";
  if (!bicValide(bic)) return "BIC invalide : 8 ou 11 caractères (ex. AGRIFRPP)";
  return null;
}

/** « Qonto (512101) » */
export function nomCompte(c: Pick<CompteBancaire, "libelle" | "compte_num">): string {
  return `${c.libelle} (${c.compte_num})`;
}

export function compteParDefaut<T extends Pick<CompteBancaire, "par_defaut">>(comptes: T[]): T | undefined {
  return comptes.find((c) => c.par_defaut);
}

/** Comptes actifs, le compte par défaut en tête. */
export function comptesActifs<T extends Pick<CompteBancaire, "archive" | "par_defaut" | "compte_num">>(comptes: T[]): T[] {
  return comptes
    .filter((c) => !c.archive)
    .sort((a, b) => Number(b.par_defaut) - Number(a.par_defaut) || a.compte_num.localeCompare(b.compte_num));
}

/** Valeur du choix « Détection automatique » à l'import d'un relevé. */
export const IMPORT_AUTOMATIQUE = "auto";

const chiffres = (s: string) => s.replace(/\D/g, "");
const sansZeros = (s: string) => s.replace(/^0+/, "");

/**
 * Compte de l'entreprise auquel appartient un relevé, d'après l'identifiant lu dans le fichier :
 * IBAN identique, sinon banque + guichet + numéro de compte (cœur d'un IBAN français), sinon numéro
 * de compte seul contenu dans un IBAN. Ambigu ou inconnu : null.
 */
export function detecterCompte<T extends Pick<CompteBancaire, "id" | "iban">>(identifiant: IdentifiantCompte | null, comptes: T[]): T | null {
  if (!identifiant) return null;
  const ibans = comptes.map((c) => ({ c, iban: c.iban.replace(/\s/g, "").toUpperCase() })).filter((x) => x.iban);
  const unique = (liste: { c: T }[]) => (liste.length === 1 ? liste[0].c : null);
  if (identifiant.iban) {
    const cible = identifiant.iban.replace(/\s/g, "").toUpperCase();
    return unique(ibans.filter((x) => x.iban === cible));
  }
  const compte = (identifiant.compte ?? "").toUpperCase();
  if (!compte) return null;
  if (identifiant.banque && identifiant.guichet) {
    const bban = `${identifiant.banque}${identifiant.guichet}${compte}`.toUpperCase();
    const trouve = unique(ibans.filter((x) => x.iban.slice(4).startsWith(bban)));
    if (trouve) return trouve;
  }
  const numero = /^\d+$/.test(compte) ? sansZeros(compte) : compte;
  if (numero.length < 5) return null;
  return unique(ibans.filter((x) => (/^\d+$/.test(numero) ? chiffres(x.iban.slice(4)) : x.iban.slice(4)).includes(numero)));
}
