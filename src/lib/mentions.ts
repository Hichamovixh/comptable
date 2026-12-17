import { ajouterJours, dateFr, prestationFr } from "./format";
import { MENTION_SANS_ESCOMPTE, conditionsPaiement, mentionEscompte } from "./identite";
import { mentionRegime } from "./tva-internationale";
import type { Client, Devis, Entreprise, Facture } from "./types";

export const LIBELLE_NATURE: Record<string, string> = {
  services: "Prestation de services",
  biens: "Livraison de biens",
  mixte: "Livraison de biens et prestation de services",
};

export const MENTION_FRANCHISE = "TVA non applicable, art. 293 B du CGI.";
export const MENTION_ESCOMPTE = MENTION_SANS_ESCOMPTE;
export const MENTION_INDEMNITE =
  "Indemnité forfaitaire pour frais de recouvrement en cas de retard de paiement : 40 € (art. L441-10 et D441-5 du Code de commerce).";

export function mentionPenalites(e: Entreprise): string {
  return `En cas de retard de paiement, pénalités au taux de ${e.taux_penalites}.`;
}

/** Données figées à l'émission si disponibles, sinon données courantes (brouillon). */
export function partiesFacture(f: Facture, entreprise: Entreprise, clientCourant: Client) {
  const emetteur: Entreprise =
    f.statut === "emise" && f.societe_snapshot ? { ...entreprise, ...f.societe_snapshot } : entreprise;
  const client: Client = f.statut === "emise" && f.client_snapshot ? f.client_snapshot : clientCourant;
  return { emetteur, client };
}

/** Infos d'en-tête et mentions légales de pied de facture (B2B et B2C). */
export function mentionsFacture(
  f: Facture,
  emetteur: Entreprise,
  client: Client,
  origine: { numero: string; date_emission: string } | null,
) {
  const avoir = f.type === "avoir";
  const infos: [string, string][] = [];
  if (!avoir && f.date_echeance) infos.push(["Échéance", dateFr(f.date_echeance)]);
  infos.push(["Opération", LIBELLE_NATURE[f.nature]]);
  infos.push(["Date de la prestation", prestationFr(f.date_prestation, f.date_emission)]);
  if (avoir && origine) infos.push(["Facture d'origine", `${origine.numero} du ${dateFr(origine.date_emission)}`]);

  const mentions: string[] = [];
  const international = emetteur.regime_tva !== "franchise" ? mentionRegime(client.regime_tva ?? "france", f.nature) : null;
  if (international) mentions.push(international);
  if (emetteur.regime_tva === "franchise") mentions.push(MENTION_FRANCHISE);
  else if (emetteur.tva_sur_debits) mentions.push("Option pour le paiement de la TVA d'après les débits.");
  mentions.push(
    // Conditions de règlement et escompte figés dans la facture : la mention d'escompte est toujours présente
    avoir ? MENTION_ESCOMPTE : `${conditionsPaiement(emetteur.delai_paiement_jours, f.mode_reglement)}. ${mentionEscompte(f.escompte_taux, f.escompte_jours)}`,
    mentionPenalites(emetteur),
  );
  if (client.est_professionnel) mentions.push(MENTION_INDEMNITE);
  return { infos, mentions };
}

export function mentionsDevis(d: Pick<Devis, "date_devis" | "validite_jours">, e: Pick<Entreprise, "regime_tva">): string[] {
  const m = [
    `Devis valable ${d.validite_jours} jours, jusqu'au ${dateFr(ajouterJours(d.date_devis, d.validite_jours))}.`,
    "Devis gratuit.",
  ];
  if (e.regime_tva === "franchise") m.push(MENTION_FRANCHISE);
  return m;
}
