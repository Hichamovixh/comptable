import "server-only";
import { lireCorrespondance, lireFichierCsv, TAILLE_MAX_OCTETS, type ChampImport, type Correspondance, type FichierCsv } from "./csv";

/**
 * Relit côté serveur le fichier envoyé et la correspondance choisie dans l'aperçu : rien de ce que
 * le navigateur a calculé n'est réutilisé (mêmes contrôles, refaits ici, puis en base).
 */
export async function lireEnvoi(fd: FormData, champs: ChampImport[]): Promise<{ fichier: FichierCsv; correspondance: Correspondance }> {
  const envoi = fd.get("fichier");
  if (!(envoi instanceof File) || envoi.size === 0) throw new Error("Choisissez un fichier CSV");
  if (envoi.size > TAILLE_MAX_OCTETS) throw new Error("Fichier trop volumineux : 1 Mo maximum");
  const fichier = lireFichierCsv(new Uint8Array(await envoi.arrayBuffer()));
  const json = fd.get("correspondance");
  const correspondance = lireCorrespondance(typeof json === "string" ? json : "", champs, fichier.entetes.length);
  return { fichier, correspondance };
}

/** « 3 créé(s), 1 mis à jour, 2 ignoré(s) » à partir du retour des fonctions SQL d'import. */
export function resumeImport(r: unknown, nom: string, enErreur: number): string {
  const v = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
  const n = (k: string) => (typeof v[k] === "number" ? (v[k] as number) : 0);
  const morceaux = [`${n("crees")} ${nom}(s) ajouté(s)`];
  if (n("mis_a_jour")) morceaux.push(`${n("mis_a_jour")} mis à jour`);
  if (n("ignores")) morceaux.push(`${n("ignores")} doublon(s) ignoré(s)`);
  if (enErreur) morceaux.push(`${enErreur} ligne(s) en erreur non importée(s)`);
  return morceaux.join(", ");
}
