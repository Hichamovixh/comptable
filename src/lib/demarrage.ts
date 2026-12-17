/**
 * Assistant de démarrage du tableau de bord : étapes calculées depuis les vraies données de l'entreprise
 * (module pur, testé). Les compteurs viennent de la fonction SQL etat_demarrage().
 */

export type EntrepriseDemarrage = {
  raison_sociale: string;
  forme_juridique: string;
  capital: number;
  siren: string;
  rcs_ville: string;
  adresse: string;
  code_postal: string;
  ville: string;
  email: string;
  tva_intra: string;
  iban: string;
  regime_tva: string;
};

export type CompteursDemarrage = {
  clients: number;
  articles: number;
  factures_emises: number;
  operations_bancaires: number;
  expert_comptable: boolean;
  reprise_balance: boolean;
  /** Écritures datées avant le début de l'exercice en cours (historique déjà présent dans l'application). */
  historique: boolean;
  /** Logo envoyé dans Paramètres (table identite_documents). */
  logo?: boolean;
};

export type EtapeDemarrage = {
  cle: string;
  titre: string;
  detail: string;
  fait: boolean;
  facultative: boolean;
  liens: { href: string; libelle: string }[];
};

/** Entreprise individuelle (pas de RCS ni de capital social obligatoires sur les factures). */
export function estEntrepriseIndividuelle(forme: string): boolean {
  return /^(ei|eirl|micro|auto|entrepreneur)/i.test(forme.trim());
}

/** Mentions légales manquantes pour facturer (art. L441-9 et R123-237 du Code de commerce, art. 242 nonies A CGI). */
export function mentionsManquantes(e: EntrepriseDemarrage): string[] {
  const manque: string[] = [];
  if (!e.raison_sociale.trim()) manque.push("raison sociale");
  if (!/^\d{9}$/.test(e.siren)) manque.push("SIREN");
  if (!e.adresse.trim() || !e.code_postal.trim() || !e.ville.trim()) manque.push("adresse du siège");
  if (!estEntrepriseIndividuelle(e.forme_juridique)) {
    if (!e.rcs_ville.trim()) manque.push("ville du RCS");
    if (!(Number(e.capital) > 0)) manque.push("capital social");
  }
  if (e.regime_tva !== "franchise" && !e.tva_intra.trim()) manque.push("n° de TVA intracommunautaire");
  if (!e.email.trim()) manque.push("email de contact");
  return manque;
}

/** Étapes, dans l'ordre conseillé. Les facultatives ne bloquent pas la fin de l'assistant. */
export function etapesDemarrage(e: EntrepriseDemarrage, c: CompteursDemarrage): EtapeDemarrage[] {
  const manque = mentionsManquantes(e);
  const etapes: EtapeDemarrage[] = [
    {
      cle: "parametres",
      titre: "Compléter les mentions légales",
      detail: manque.length ? `À renseigner : ${manque.join(", ")}.` : "Toutes les mentions obligatoires de vos factures sont renseignées.",
      fait: manque.length === 0,
      facultative: false,
      liens: [{ href: "/parametres", libelle: "Paramètres de l'entreprise" }],
    },
    {
      cle: "iban",
      titre: "Ajouter votre IBAN",
      detail: "Imprimé sur chaque facture avec un QR code de virement : vos clients paient plus vite.",
      fait: Boolean(e.iban.trim()),
      facultative: false,
      liens: [{ href: "/parametres#iban", libelle: "Saisir l'IBAN" }],
    },
    {
      cle: "logo",
      titre: "Ajouter votre logo",
      detail: c.logo
        ? "Votre logo figure sur vos devis, factures, liens clients et emails."
        : "Devis et factures à l'image de votre entreprise : logo, couleur et textes d'accompagnement.",
      fait: Boolean(c.logo),
      facultative: true,
      liens: [{ href: "/parametres#documents", libelle: "Envoyer le logo" }],
    },
    {
      cle: "clients",
      titre: "Ajouter vos clients",
      detail: c.clients > 0 ? `${c.clients} client(s) enregistré(s).` : "Un par un, ou tous d'un coup depuis l'export de votre ancien logiciel ou d'Excel.",
      fait: c.clients > 0,
      facultative: false,
      liens: [
        { href: "/clients/import", libelle: "Importer un fichier CSV" },
        { href: "/clients", libelle: "Ajouter un client" },
      ],
    },
    {
      cle: "catalogue",
      titre: "Préparer votre catalogue de prestations",
      detail: c.articles > 0 ? `${c.articles} prestation(s) au catalogue.` : "Prix, unité et TVA proposés dès les premières lettres tapées dans vos devis et factures.",
      fait: c.articles > 0,
      facultative: true,
      liens: [
        { href: "/catalogue/import", libelle: "Importer un fichier CSV" },
        { href: "/catalogue", libelle: "Ajouter une prestation" },
      ],
    },
    {
      cle: "facture",
      titre: "Émettre votre première facture",
      detail: c.factures_emises > 0 ? `${c.factures_emises} facture(s) émise(s).` : "Numérotée, conforme Factur-X, avec le lien de paiement à envoyer au client.",
      fait: c.factures_emises > 0,
      facultative: false,
      liens: [{ href: "/factures/nouvelle", libelle: "Créer une facture" }],
    },
    {
      cle: "banque",
      titre: "Importer un relevé bancaire",
      detail: c.operations_bancaires > 0 ? `${c.operations_bancaires} opération(s) importée(s).` : "Fichier CSV ou OFX de votre banque : rapprochement automatique avec vos factures et dépenses.",
      fait: c.operations_bancaires > 0,
      facultative: false,
      liens: [{ href: "/banque", libelle: "Importer un relevé" }],
    },
  ];
  // Reprise d'un exercice précédent : utile seulement tant que l'application n'a pas d'historique propre
  if (!c.historique || c.reprise_balance) {
    etapes.push({
      cle: "reprise",
      titre: "Reprendre les soldes de l'exercice précédent",
      detail: c.reprise_balance
        ? "Balance d'ouverture reprise : trésorerie, créances et capitaux propres partent des bons montants."
        : "Si votre société existait avant : importez la balance de clôture N-1 fournie par votre expert-comptable.",
      fait: c.reprise_balance,
      facultative: true,
      liens: [{ href: "/etats/reprise", libelle: "Importer la balance N-1" }],
    });
  }
  etapes.push({
    cle: "expert",
    titre: "Inviter votre expert-comptable",
    detail: c.expert_comptable ? "Votre expert-comptable a accès à vos chiffres en lecture seule." : "Accès en lecture seule à vos chiffres et au FEC, sans échange de fichiers.",
    fait: c.expert_comptable,
    facultative: true,
    liens: [{ href: "/equipe", libelle: "Inviter" }],
  });
  return etapes;
}

/** Progression : étapes faites / total, et assistant terminé quand toutes les étapes obligatoires le sont. */
export function progression(etapes: EtapeDemarrage[]): { faites: number; total: number; termine: boolean } {
  return {
    faites: etapes.filter((e) => e.fait).length,
    total: etapes.length,
    termine: etapes.every((e) => e.fait || e.facultative),
  };
}
