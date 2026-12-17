/** Régimes de TVA selon le client (module pur) : France, UE (services / biens), hors UE. */

export type RegimeClient = "france" | "ue_services" | "ue_biens" | "hors_ue";

export const LIBELLE_REGIME: Record<RegimeClient, string> = {
  france: "France — TVA française",
  ue_services: "UE, entreprise — prestations de services (autoliquidation)",
  ue_biens: "UE, entreprise — livraison de biens (exonérée)",
  hors_ue: "Hors Union européenne (export)",
};

const UE = new Set(["AT", "BE", "BG", "CY", "CZ", "DE", "DK", "EE", "ES", "FI", "GR", "HR", "HU", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PL", "PT", "RO", "SE", "SI", "SK"]);
const DOM = new Set(["RE", "GP", "MQ", "GF", "YT"]);

/** Vrai pour un État membre de l'Union européenne autre que la France (code ISO ; « EL » = Grèce). */
export function estPaysUE(codePays: string): boolean {
  const c = codePays.toUpperCase();
  return UE.has(c === "EL" ? "GR" : c);
}

/** Régime proposé d'après le pays (code ISO) et la qualité de professionnel. */
export function regimeSuggere(codePays: string, professionnel: boolean, nature: "services" | "biens" = "services"): RegimeClient {
  const c = codePays.toUpperCase();
  if (c === "FR" || c === "MC" || DOM.has(c)) return "france";
  if (UE.has(c)) return professionnel ? (nature === "biens" ? "ue_biens" : "ue_services") : "france";
  return "hors_ue";
}

/** Mention légale obligatoire sur la facture. */
export function mentionRegime(r: RegimeClient, nature: string): string | null {
  switch (r) {
    case "ue_services":
      return "Autoliquidation : TVA due par le preneur (article 283-2 du CGI, article 196 de la directive 2006/112/CE).";
    case "ue_biens":
      return "Exonération de TVA, article 262 ter I du CGI (livraison intracommunautaire).";
    case "hors_ue":
      return nature === "biens"
        ? "Exonération de TVA, article 262 I du CGI (exportation)."
        : "TVA non applicable, article 259-1 du CGI (prestation hors de France).";
    default:
      return null;
  }
}

/** Catégorie de TVA EN 16931 et motif d'exonération (code VATEX). */
export function categorieRegime(r: RegimeClient): { code: "AE" | "K" | "G"; motif: string; vatex: string } | null {
  switch (r) {
    case "ue_services":
      return { code: "AE", motif: "Autoliquidation", vatex: "VATEX-EU-AE" };
    case "ue_biens":
      return { code: "K", motif: "Livraison intracommunautaire exonérée", vatex: "VATEX-EU-IC" };
    case "hors_ue":
      return { code: "G", motif: "Exportation hors UE", vatex: "VATEX-EU-G" };
    default:
      return null;
  }
}
