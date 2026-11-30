/** Identité commerciale : à personnaliser avant lancement (nom, offres, prix, éditeur). */
export const MARQUE = {
  nom: "Compta",
  accroche: "Devis, factures électroniques, banque et comptabilité pour indépendants et TPE.",
  emailSupport: "support@exemple.fr",
  editeur: {
    raisonSociale: "[RAISON SOCIALE DE L'ÉDITEUR]",
    forme: "SASU",
    capital: "[CAPITAL] €",
    siege: "[ADRESSE DU SIÈGE]",
    rcs: "[RCS VILLE + SIREN]",
    directeurPublication: "[NOM DU DIRIGEANT]",
    hebergeur: "Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, États-Unis",
    hebergeurDonnees: "Supabase (base de données hébergée dans l'Union européenne)",
  },
} as const;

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
