/**
 * Identité commerciale : SEULE source à modifier avant lancement (nom, offres, prix, éditeur).
 * Les valeurs « [À COMPLÉTER : …] » sont affichées en surbrillance sur le site tant qu'elles ne sont pas remplies.
 */
export const MARQUE = {
  nom: "Compta",
  accroche: "Devis, factures électroniques, banque et comptabilité pour indépendants et TPE.",
  emailSupport: "support@exemple.fr",
  editeur: {
    raisonSociale: "[À COMPLÉTER : raison sociale de l'éditeur]",
    forme: "SASU",
    capital: "[À COMPLÉTER : capital social] €",
    siege: "[À COMPLÉTER : adresse du siège social]",
    rcs: "[À COMPLÉTER : RCS ville + numéro SIREN]",
    tvaIntracom: "[À COMPLÉTER : numéro de TVA intracommunautaire]",
    telephone: "[À COMPLÉTER : numéro de téléphone de contact]",
    directeurPublication: "[À COMPLÉTER : nom du directeur de la publication]",
    hebergeur: "[À COMPLÉTER : hébergeur exact de l'application, par défaut Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, États-Unis]",
    hebergeurDonnees: "[À COMPLÉTER : Supabase Inc., région du projet (Francfort ou Paris) dans l'Union européenne]",
    villeTribunal: "[À COMPLÉTER : ville du tribunal de commerce compétent]",
  },
} as const;

/** Durée de l'essai gratuit : doit rester égale à la valeur par défaut de entreprises.essai_fin (migration 0001). */
export const ESSAI_JOURS = 30;

/** Taux de TVA appliqué aux abonnements (affichage des prix TTC). */
export const TAUX_TVA_ABONNEMENT = 0.2;

/** Passer à true une fois les textes de /legal relus et validés par un juriste : l'encart d'avertissement disparaît. */
export const TEXTES_LEGAUX_RELUS = false;

/** Date de version des documents légaux (affichée en tête de chaque document). */
export const VERSION_TEXTES_LEGAUX = "[À COMPLÉTER : date de mise en ligne des textes]";

/**
 * Facture électronique : nom de la plateforme agréée partenaire une fois le raccordement ouvert aux clients.
 * Tant que la valeur est null, le site indique que le raccordement est en préparation.
 */
export const FACTURE_ELECTRONIQUE: { plateformePartenaire: string | null } = { plateformePartenaire: null };

/** Vrai pour une valeur encore à renseigner (« [À COMPLÉTER : …] »). */
export function estACompleter(valeur: string): boolean {
  return valeur.includes("[À COMPLÉTER");
}

export type CodeOffre = "solo" | "pro";

export const OFFRES: { code: CodeOffre; nom: string; prixMensuelHT: number; pour: string; inclus: string[] }[] = [
  {
    code: "solo",
    nom: "Solo",
    prixMensuelHT: 12,
    pour: "Freelances et SASU/EURL sans salarié",
    inclus: [
      "Devis et factures illimités",
      "Factur-X (facture électronique EN 16931)",
      "Dépenses et justificatifs",
      "Import bancaire et rapprochement",
      "TVA, bilan, export FEC",
      "1 utilisateur + accès expert-comptable",
    ],
  },
  {
    code: "pro",
    nom: "Pro",
    prixMensuelHT: 24,
    pour: "TPE avec associés ou collaborateurs",
    inclus: ["Tout Solo", "Utilisateurs illimités (associés, assistants)", "Rôles et droits par utilisateur", "Support prioritaire"],
  },
];
