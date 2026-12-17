/**
 * Lecture d'une facture reçue, quel que soit son format XML : CII (Factur-X, UN/CEFACT) ou UBL 2.1
 * (Invoice / CreditNote). Le document n'est analysé qu'une fois (parseur défensif de lecture-cii).
 * Module pur.
 */
import { ErreurLectureCII, lireFactureCIIArbre, parserXml, type FactureCII } from "./lecture-cii";
import { lireFactureUBLArbre } from "./lecture-ubl";

export type FormatFacture = "CII" | "UBL";

export function lireFactureXml(xml: string): FactureCII & { format: FormatFacture } {
  const racine = parserXml(xml);
  if (racine.nom === "CrossIndustryInvoice") return { ...lireFactureCIIArbre(racine), format: "CII" };
  if (racine.nom === "Invoice" || racine.nom === "CreditNote") return { ...lireFactureUBLArbre(racine), format: "UBL" };
  throw new ErreurLectureCII("Format de facture non reconnu : CII (Factur-X) ou UBL 2.1 attendu");
}
