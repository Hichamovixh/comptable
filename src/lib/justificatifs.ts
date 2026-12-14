/** Contrôles communs des justificatifs de dépense (création et ajout après coup). */

export const TYPES_JUSTIFICATIF = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic"];
export const TAILLE_MAX_JUSTIFICATIF = 10 * 1024 * 1024;
/** Attribut `accept` des champs de fichier. */
export const ACCEPT_JUSTIFICATIF = "application/pdf,image/*";

type Fichier = { name: string; size: number; type: string };

/** Vérifie type et taille (lève une erreur lisible) et renvoie l'extension normalisée. */
export function verifierJustificatif(f: Fichier): string {
  if (f.size <= 0) throw new Error("Justificatif : fichier vide");
  if (f.size > TAILLE_MAX_JUSTIFICATIF) throw new Error("Justificatif : 10 Mo maximum");
  if (!TYPES_JUSTIFICATIF.includes(f.type)) throw new Error("Justificatif : PDF ou image uniquement");
  return (f.name.includes(".") ? f.name.split(".").pop() ?? "" : "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "bin";
}

/** Chemin de stockage : le premier dossier est l'entreprise (contrôlé par la RLS du bucket). */
export function cheminJustificatif(entrepriseId: string, ext: string, annee: number, id: string = crypto.randomUUID()): string {
  return `${entrepriseId}/${annee}/${id}.${ext}`;
}
