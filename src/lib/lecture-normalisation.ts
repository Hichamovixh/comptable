/** Schéma de lecture d'un justificatif et contrôles de cohérence (module pur, testable). */
import { z } from "zod";

export const Lecture = z.object({
  lisible: z.boolean().describe("false si le document n'est pas un justificatif de dépense lisible"),
  fournisseur: z.string().describe("Nom commercial du vendeur, sans forme juridique superflue"),
  date: z.string().describe("Date de la facture ou du ticket au format AAAA-MM-JJ, chaîne vide si absente"),
  numero: z.string().describe("Numéro de facture ou de ticket, chaîne vide si absent"),
  libelle: z.string().describe("Description courte de l'achat (5 à 8 mots)"),
  montant_ht: z.number().describe("Total hors taxes en euros"),
  montant_tva: z.number().describe("Total de la TVA en euros, 0 si aucune TVA"),
  montant_ttc: z.number().describe("Total toutes taxes comprises en euros"),
  taux_tva_principal: z.enum(["20", "10", "5.5", "2.1", "0"]).describe("Taux de TVA majoritaire"),
  compte: z.string().describe("Numéro du compte de charge le plus adapté, choisi dans la liste fournie"),
  remarque: z.string().describe("Point d'attention éventuel (devise étrangère, montant illisible...), chaîne vide sinon"),
});

export type LectureJustificatif = z.infer<typeof Lecture>;

/** Contrôles de cohérence avant de proposer quoi que ce soit (montants, date, compte autorisé). */
export function normaliserLecture(r: LectureJustificatif, comptesAutorises: string[]): LectureJustificatif {
  const arr = (n: number) => Math.round(n * 100) / 100;
  const ht = arr(Math.max(0, r.montant_ht));
  const tva = arr(Math.max(0, r.montant_tva));
  const ttc = arr(Math.max(0, r.montant_ttc));
  const alertes = [r.remarque].filter(Boolean);
  if (Math.abs(ht + tva - ttc) > 0.02) alertes.push(`Montants incohérents (HT ${ht} + TVA ${tva} ≠ TTC ${ttc}) : vérifiez`);
  return {
    ...r,
    montant_ht: ht,
    montant_tva: tva,
    montant_ttc: ttc,
    date: /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : "",
    compte: comptesAutorises.includes(r.compte) ? r.compte : "",
    fournisseur: r.fournisseur.trim().slice(0, 120),
    libelle: r.libelle.trim().slice(0, 200),
    remarque: alertes.join(" · "),
  };
}
