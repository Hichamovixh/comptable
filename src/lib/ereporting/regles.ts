/**
 * ============================================================================================
 *  E-REPORTING — HYPOTHÈSES RÉGLEMENTAIRES PARAMÉTRABLES (À VÉRIFIER SUR LES TEXTES EN VIGUEUR)
 * ============================================================================================
 *
 * Ce fichier regroupe les SEULES valeurs réglementaires dont dépend le calcul de l'e-reporting :
 * fréquences de transmission par régime de TVA, délai indicatif, date de début de l'obligation,
 * périmètre des données de paiement. Elles reprennent les principes publics de la réforme
 * (articles 289 bis et 290 du CGI, spécifications externes de la facturation électronique) tels
 * qu'ils étaient connus à l'écriture du code ; les textes et leur calendrier ont déjà changé.
 * Les sites de l'administration n'ayant pas pu être consultés, CHAQUE VALEUR EST À VALIDER avec la
 * plateforme agréée partenaire et la documentation officielle avant la mise en service.
 *
 * Les fréquences sont en outre modifiables par entreprise (table ereporting_parametres, page
 * E-reporting) : une évolution réglementaire se suit en changeant ce fichier (valeurs par défaut)
 * ou le réglage de l'entreprise, sans migration.
 * Module pur.
 */

export const FREQUENCES = ["decade", "mensuelle", "bimestrielle", "trimestrielle"] as const;
export type Frequence = (typeof FREQUENCES)[number];

export const LIBELLES_FREQUENCE: Record<Frequence, string> = {
  decade: "Par décade (1-10, 11-20, 21-fin du mois)",
  mensuelle: "Mensuelle",
  bimestrielle: "Tous les deux mois",
  trimestrielle: "Trimestrielle",
};

export type FluxEReporting = "transactions" | "paiements";

export const LIBELLES_FLUX: Record<FluxEReporting, string> = {
  transactions: "Données de transaction",
  paiements: "Données de paiement",
};

export type RegimeTvaEntreprise = "franchise" | "reel_simplifie" | "reel_normal";

/**
 * HYPOTHÈSE : fréquence par défaut selon le régime de TVA de l'entreprise.
 *  - réel normal (déclaration mensuelle) : transactions par décade, paiements par mois ;
 *  - réel simplifié : transactions et paiements par mois ;
 *  - franchise en base : transactions et paiements tous les deux mois.
 * Le réel normal sur option trimestrielle n'est pas distingué dans l'application : réglez alors la
 * fréquence de l'entreprise sur « mensuelle » si les textes le prévoient.
 */
export const FREQUENCES_PAR_DEFAUT: Record<RegimeTvaEntreprise, Record<FluxEReporting, Frequence>> = {
  reel_normal: { transactions: "decade", paiements: "mensuelle" },
  reel_simplifie: { transactions: "mensuelle", paiements: "mensuelle" },
  franchise: { transactions: "bimestrielle", paiements: "bimestrielle" },
};

/** HYPOTHÈSE : date limite indicative de transmission = fin de la période + ce nombre de jours. */
export const DELAI_TRANSMISSION_JOURS = 10;

/** HYPOTHÈSE : début de l'e-reporting pour les PME, TPE et micro-entreprises (réglable par entreprise). */
export const DEBUT_OBLIGATION_PME = "2027-09-01";

/**
 * HYPOTHÈSE : les données de paiement portent sur les prestations de services dont la TVA française
 * est exigible à l'encaissement. Une entreprise en franchise en base ne collecte pas de TVA : aucune
 * donnée de paiement n'est alors calculée (mettre à true si les textes en exigent quand même).
 */
export const PAIEMENTS_EN_FRANCHISE = false;

/** Nombre de jours examinés en arrière par la tâche quotidienne (périodes échues non transmises). */
export const FENETRE_RATTRAPAGE_JOURS = 120;

export function frequenceEffective(regime: RegimeTvaEntreprise, flux: FluxEReporting, choisie: string | null | undefined): Frequence {
  return choisie && (FREQUENCES as readonly string[]).includes(choisie) ? (choisie as Frequence) : FREQUENCES_PAR_DEFAUT[regime][flux];
}
