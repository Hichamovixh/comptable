export type TauxTva = 0 | 2.1 | 5.5 | 10 | 20;
export const TAUX_TVA: readonly TauxTva[] = [20, 10, 5.5, 2.1, 0];

export type Ligne = {
  designation: string;
  quantite: number;
  unite: string;
  prix_unitaire_ht: number;
  taux_tva: TauxTva;
};

export type Ventilation = { taux: number; base_ht: number; tva: number };

export type RegimeTva = "franchise" | "reel_simplifie" | "reel_normal";

export type Role = "proprietaire" | "admin" | "membre" | "comptable";

export type Entreprise = {
  id: string;
  code_ape: string;
  regime_fiscal: "is" | "ir";
  plan: "essai" | "solo" | "pro" | "cabinet";
  essai_fin: string;
  abonnement_statut: "essai" | "actif" | "impaye" | "annule";
  abonnement_fin: string | null;
  stripe_customer_id?: string | null;
  relances_auto?: boolean;
  raison_sociale: string;
  forme_juridique: string;
  capital: number;
  siren: string;
  rcs_ville: string;
  adresse: string;
  code_postal: string;
  ville: string;
  tva_intra: string;
  email: string;
  telephone: string;
  iban: string;
  bic: string;
  regime_tva: RegimeTva;
  tva_sur_debits: boolean;
  debut_exercice: string;
  fin_exercice: string;
  delai_paiement_jours: number;
  taux_penalites: string;
  prefixe_devis: string;
  prefixe_facture: string;
  mentions_libres: string;
};

export type Client = {
  id: string;
  telephone: string;
  regime_tva?: "france" | "ue_services" | "ue_biens" | "hors_ue";
  code: string;
  nom: string;
  est_professionnel: boolean;
  siren: string;
  tva_intra: string;
  adresse: string;
  code_postal: string;
  ville: string;
  pays: string;
  email: string;
};

export type StatutDevis = "brouillon" | "envoye" | "accepte" | "refuse";

type Totaux = {
  lignes: Ligne[];
  total_ht: number;
  total_tva: number;
  total_ttc: number;
  ventilation_tva: Ventilation[];
};

export type Devis = Totaux & {
  id: string;
  client_id: string;
  numero: string;
  date_devis: string;
  validite_jours: number;
  objet: string;
  statut: StatutDevis;
  notes: string;
  facture_id: string | null;
  /** Textes d'introduction et de conclusion (repris des réglages de l'entreprise à la création). */
  texte_intro?: string;
  texte_conclusion?: string;
};

export type Nature = "services" | "biens" | "mixte";

export type Facture = Totaux & {
  id: string;
  entreprise_id?: string;
  client_id: string;
  type: "facture" | "avoir";
  est_acompte?: boolean;
  facture_origine_id: string | null;
  devis_id: string | null;
  numero: string | null;
  statut: "brouillon" | "emise";
  date_emission: string | null;
  date_echeance: string | null;
  date_prestation: string;
  nature: Nature;
  objet: string;
  notes: string;
  derniere_relance: string | null;
  emise_le: string | null;
  facturx_path?: string | null;
  client_snapshot: Client | null;
  societe_snapshot: Entreprise | null;
  /** Textes et conditions de paiement figés dans la facture (repris des réglages de l'entreprise à la création). */
  texte_intro?: string;
  texte_conclusion?: string;
  escompte_taux?: number;
  escompte_jours?: number;
  mode_reglement?: string;
};

export type Paiement = {
  id: string;
  facture_id: string;
  date_paiement: string;
  montant: number;
  mode: string;
  reference: string;
  compte_bancaire_id?: string;
};

/** Compte bancaire de l'entreprise (compte comptable 512xxx propre). */
export type CompteBancaire = {
  id: string;
  libelle: string;
  banque: string;
  iban: string;
  bic: string;
  compte_num: string;
  par_defaut: boolean;
  archive: boolean;
};

export type Depense = {
  id: string;
  date_depense: string;
  fournisseur: string;
  libelle: string;
  compte: string;
  montant_ht: number;
  montant_tva: number;
  montant_ttc: number;
  date_paiement: string | null;
  justificatif_path: string | null;
  compte_bancaire_id?: string | null;
};

export type Compte = { numero: string; libelle: string; usage_depense: boolean };

export type Ecriture = {
  journal_code: string;
  journal_lib: string;
  date_ecriture: string;
  piece_ref: string;
  piece_date: string;
  source_id: string;
  ordre: number;
  compte_num: string;
  aux_num: string | null;
  aux_lib: string | null;
  libelle: string;
  debit: number;
  credit: number;
};

export type EtatAction = { erreur?: string; ok?: string };
