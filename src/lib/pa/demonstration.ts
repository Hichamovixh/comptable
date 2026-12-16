/**
 * Factures fournisseurs de démonstration (simulateur) : Factur-X EN 16931 complets, générés par les
 * mêmes modules que les factures émises, de façon déterministe à partir de leur identifiant.
 * Fournisseurs fictifs (SIREN de la plage 900…, valides au contrôle de Luhn). Module pur.
 */
import { calculerTotaux } from "../calc";
import { genererCII } from "../facturx/cii";
import { genererPdfFacturX } from "../facturx/pdf";
import { mentionsFacture } from "../mentions";
import type { Client, Entreprise, Facture, Ligne } from "../types";
import { ErreurPA, type FichierRecu } from "./types";

type ModeleDemo = {
  nom: string;
  siren: string;
  ville: string;
  code_postal: string;
  adresse: string;
  objet: string;
  nature: Facture["nature"];
  lignes: Ligne[];
};

export const MODELES_DEMONSTRATION: readonly ModeleDemo[] = [
  {
    nom: "Nuage Hébergement SAS (démo)",
    siren: "900000019",
    ville: "Lille",
    code_postal: "59000",
    adresse: "10 rue des Serveurs",
    objet: "Hébergement et nom de domaine",
    nature: "services",
    lignes: [
      { designation: "Hébergement mutualisé — mois en cours", quantite: 1, unite: "mois", prix_unitaire_ht: 29.9, taux_tva: 20 },
      { designation: "Renouvellement de nom de domaine", quantite: 1, unite: "an", prix_unitaire_ht: 12, taux_tva: 20 },
    ],
  },
  {
    nom: "Imprimerie du Vexin (démo)",
    siren: "900000027",
    ville: "Pontoise",
    code_postal: "95300",
    adresse: "3 place du Marché",
    objet: "Cartes de visite et brochures",
    nature: "biens",
    lignes: [
      { designation: "Cartes de visite (500 ex.)", quantite: 1, unite: "lot", prix_unitaire_ht: 85, taux_tva: 20 },
      { designation: "Brochures A5 (200 ex.)", quantite: 2, unite: "lot", prix_unitaire_ht: 62.5, taux_tva: 20 },
      { designation: "Guide pratique de la facture électronique", quantite: 1, unite: "u", prix_unitaire_ht: 24, taux_tva: 5.5 },
    ],
  },
  {
    nom: "Cabinet Conseil Juridique Martin (démo)",
    siren: "900000035",
    ville: "Paris",
    code_postal: "75008",
    adresse: "22 avenue de la Loi",
    objet: "Assistance juridique annuelle",
    nature: "services",
    lignes: [{ designation: "Rédaction des conditions générales de vente", quantite: 1, unite: "forfait", prix_unitaire_ht: 450, taux_tva: 20 }],
  },
];

const PREFIXE = "SIM-RECUE";

/** Identifiant d'une facture de démonstration : SIM-RECUE-AAAAMMJJ-<n°>-<SIREN du destinataire>. */
export function identifiantDemonstration(jour: string, index: number, sirenDestinataire: string): string {
  return `${PREFIXE}-${jour.replaceAll("-", "")}-${index}-${sirenDestinataire}`;
}

export function lireIdentifiantDemonstration(identifiant: string): { jour: string; index: number; siren: string } | null {
  const m = /^SIM-RECUE-(\d{4})(\d{2})(\d{2})-(\d)-(\d{9})$/.exec(identifiant);
  if (!m) return null;
  const index = Number(m[4]);
  if (index >= MODELES_DEMONSTRATION.length) return null;
  return { jour: `${m[1]}-${m[2]}-${m[3]}`, index, siren: m[5] };
}

function ajouterJours(jour: string, n: number): string {
  const d = new Date(`${jour}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function entrepriseFictive(m: ModeleDemo): Entreprise {
  return {
    id: `demo-${m.siren}`, code_ape: "", regime_fiscal: "is", plan: "pro", essai_fin: "2099-12-31", abonnement_statut: "actif",
    abonnement_fin: null, raison_sociale: m.nom, forme_juridique: "SAS", capital: 10000, siren: m.siren, rcs_ville: m.ville,
    adresse: m.adresse, code_postal: m.code_postal, ville: m.ville, tva_intra: tvaIntraDemo(m.siren), email: "",
    telephone: "", iban: "FR7630006000011234567890189", bic: "AGRIFRPP", regime_tva: "reel_normal", tva_sur_debits: false,
    debut_exercice: "2026-01-01", fin_exercice: "2026-12-31", delai_paiement_jours: 30,
    taux_penalites: "3 fois le taux d'intérêt légal", prefixe_devis: "DE", prefixe_facture: "F", mentions_libres: "",
  };
}

/** N° de TVA intracommunautaire français calculé depuis le SIREN (clé = (12 + 3 × (SIREN mod 97)) mod 97). */
function tvaIntraDemo(siren: string): string {
  const cle = (12 + 3 * (Number(siren) % 97)) % 97;
  return `FR${String(cle).padStart(2, "0")}${siren}`;
}

/** Facture (données) de démonstration correspondant à l'identifiant. */
export function factureDemonstration(identifiant: string, destinataire: { nom: string }): { facture: Facture; emetteur: Entreprise; client: Client } {
  const info = lireIdentifiantDemonstration(identifiant);
  if (!info) throw new ErreurPA("Facture de démonstration inconnue", "introuvable", true);
  const m = MODELES_DEMONSTRATION[info.index];
  const t = calculerTotaux(m.lignes);
  const dateEmission = ajouterJours(info.jour, -(info.index + 1));
  const facture: Facture = {
    id: identifiant, client_id: "demo", type: "facture", facture_origine_id: null, devis_id: null,
    numero: `F-${info.jour.slice(0, 4)}-${info.jour.slice(5, 7)}${info.jour.slice(8, 10)}${info.index + 1}`,
    statut: "emise", date_emission: dateEmission, date_echeance: ajouterJours(dateEmission, 30), date_prestation: dateEmission,
    nature: m.nature, objet: m.objet, notes: "", lignes: m.lignes, total_ht: t.total_ht, total_tva: t.total_tva,
    total_ttc: t.total_ttc, ventilation_tva: t.ventilation, derniere_relance: null, emise_le: `${dateEmission}T09:00:00Z`,
    client_snapshot: null, societe_snapshot: null,
  };
  const client: Client = {
    id: "demo", code: "C00001", nom: destinataire.nom || `Entreprise ${info.siren}`, est_professionnel: true, siren: info.siren,
    tva_intra: tvaIntraDemo(info.siren), adresse: "", code_postal: "", ville: "", pays: "France", email: "", telephone: "",
    regime_tva: "france",
  };
  return { facture, emetteur: entrepriseFictive(m), client };
}

export function xmlDemonstration(identifiant: string, destinataire: { nom: string }): string {
  const { facture, emetteur, client } = factureDemonstration(identifiant, destinataire);
  return genererCII({ facture, emetteur, client, origine: null });
}

/** PDF Factur-X complet d'une facture de démonstration. */
export async function fichierDemonstration(identifiant: string, destinataire: { nom: string }): Promise<FichierRecu> {
  const { facture, emetteur, client } = factureDemonstration(identifiant, destinataire);
  const xml = genererCII({ facture, emetteur, client, origine: null });
  const { infos, mentions } = mentionsFacture(facture, emetteur, client, null);
  const contenu = await genererPdfFacturX({ facture, emetteur, client, infos, mentions, xml });
  return { contenu, type: "application/pdf", nom: `${facture.numero}.pdf` };
}
