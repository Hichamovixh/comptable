/** Nom de fichier sûr pour un numéro de facture (FA-2026-0001 → FA-2026-0001.pdf). */
export function nomFichierFacture(numero: string, ext: "pdf" | "xml"): string {
  return `${numero.replace(/[^A-Za-z0-9_-]/g, "_")}.${ext}`;
}

/**
 * Chemin de l'exemplaire archivé dans le bucket « factures » : dossier de l'entreprise
 * (contrôlé par la politique de lecture et par _enregistrer_archive_facturx), année d'émission,
 * numéro. Le suffixe (aléatoire) sert si le chemin nominal est déjà occupé.
 */
export function cheminArchive(entrepriseId: string, dateEmission: string | null, numero: string, suffixe?: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(entrepriseId)) throw new Error("Entreprise invalide");
  const annee = /^\d{4}/.test(dateEmission ?? "") ? dateEmission!.slice(0, 4) : "sans-date";
  const base = nomFichierFacture(numero, "pdf").slice(0, -4);
  const fin = suffixe ? `-${suffixe.replace(/[^A-Za-z0-9]/g, "").slice(0, 16)}` : "";
  return `${entrepriseId}/${annee}/${base}${fin}.pdf`;
}
