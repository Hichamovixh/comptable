/**
 * Génère des Factur-X de test (cas variés) dans le dossier passé en argument.
 * Validation : `npm run test:facturx` (voir README) — XSD/schematron EN 16931 + PDF/A-3 via Mustang.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { genererCII } from "../src/lib/facturx/cii";
import { genererPdfFacturX } from "../src/lib/facturx/pdf";
import { calculerTotaux } from "../src/lib/calc";
import { mentionsFacture } from "../src/lib/mentions";
import type { Client, Entreprise, Facture, Ligne } from "../src/lib/types";

const sortie = process.argv[2] ?? "facturx-tests";
mkdirSync(sortie, { recursive: true });

const entreprise: Entreprise = {
  id: "e1", raison_sociale: "HD Conseil", forme_juridique: "SASU", capital: 1000, siren: "552032534",
  rcs_ville: "Pontoise", code_ape: "6202A", adresse: "12 rue des Lilas", code_postal: "95000", ville: "Cergy",
  tva_intra: "FR33552032534", email: "contact@hd-conseil.fr", telephone: "0102030405",
  iban: "FR7630006000011234567890189", bic: "AGRIFRPP", regime_tva: "reel_simplifie", tva_sur_debits: false,
  regime_fiscal: "is", debut_exercice: "2026-01-01", fin_exercice: "2026-12-31", delai_paiement_jours: 30,
  taux_penalites: "3 fois le taux d'intérêt légal", prefixe_devis: "DE", prefixe_facture: "FA",
  mentions_libres: "", plan: "essai", essai_fin: "2026-12-31", abonnement_statut: "essai", abonnement_fin: null,
};

const client: Client = {
  id: "c1", code: "C00001", nom: "ACME Industrie", est_professionnel: true, siren: "732829320",
  tva_intra: "FR44732829320", adresse: "5 avenue de l'Europe", code_postal: "69002", ville: "Lyon",
  pays: "France", email: "compta@acme.fr", telephone: "",
};

function facture(lignes: Ligne[], extra: Partial<Facture> = {}): Facture {
  const t = calculerTotaux(lignes);
  return {
    id: "f1", client_id: "c1", type: "facture", facture_origine_id: null, devis_id: null,
    numero: "FA-2026-0001", statut: "emise", date_emission: "2026-11-20", date_echeance: "2026-12-20",
    date_prestation: "novembre 2026", nature: "services", objet: "Audit Microsoft 365", notes: "",
    lignes, total_ht: t.total_ht, total_tva: t.total_tva, total_ttc: t.total_ttc, ventilation_tva: t.ventilation,
    derniere_relance: null, emise_le: "2026-11-20T09:00:00Z", client_snapshot: null, societe_snapshot: null,
    ...extra,
  };
}

const cas: { nom: string; f: Facture; e: Entreprise; c: Client; origine?: { numero: string; date_emission: string }; paye?: number }[] = [
  {
    nom: "01-standard-multitaux",
    e: entreprise, c: client,
    f: facture([
      { designation: "Audit de la configuration Entra ID", quantite: 2, unite: "j", prix_unitaire_ht: 650, taux_tva: 20 },
      { designation: "Formation & support\nSession de 3 h « bonnes pratiques »", quantite: 3, unite: "h", prix_unitaire_ht: 90, taux_tva: 20 },
      { designation: "Ouvrage technique", quantite: 1, unite: "u", prix_unitaire_ht: 39.9, taux_tva: 5.5 },
      { designation: "Geste commercial", quantite: 1, unite: "forfait", prix_unitaire_ht: -50, taux_tva: 20 },
    ]),
    paye: 500,
  },
  {
    nom: "02-avoir",
    e: entreprise, c: client,
    f: facture([{ designation: "Annulation jour d'audit", quantite: 1, unite: "j", prix_unitaire_ht: 650, taux_tva: 20 }], {
      type: "avoir", numero: "FA-2026-0002", facture_origine_id: "f1", date_echeance: "2026-11-21", date_emission: "2026-11-21",
    }),
    origine: { numero: "FA-2026-0001", date_emission: "2026-11-20" },
  },
  {
    nom: "03-franchise-particulier-etranger",
    e: { ...entreprise, regime_tva: "franchise", tva_intra: "", iban: "" },
    c: { ...client, nom: "Jean Dupont", est_professionnel: false, siren: "", tva_intra: "", pays: "Belgique", code_postal: "1000", ville: "Bruxelles" },
    f: facture([{ designation: "Création de site vitrine", quantite: 1, unite: "forfait", prix_unitaire_ht: 1200, taux_tva: 0 }]),
  },
  {
    nom: "04-multipage",
    e: entreprise, c: client,
    f: facture(
      Array.from({ length: 45 }, (_, i): Ligne => ({
        designation: `Intervention n°${i + 1} - maintenance poste de travail et mise à jour des stratégies de sécurité`,
        quantite: 1.5, unite: "h", prix_unitaire_ht: 72.5, taux_tva: 20,
      })),
    ),
  },
  {
    nom: "05-facture-acompte",
    e: entreprise, c: client,
    f: facture([
      { designation: "Acompte de 30 % sur devis DE-2026-0001 — Refonte site (TVA 5.5 %)", quantite: 1, unite: "", prix_unitaire_ht: 30, taux_tva: 5.5 },
      { designation: "Acompte de 30 % sur devis DE-2026-0001 — Refonte site (TVA 20 %)", quantite: 1, unite: "", prix_unitaire_ht: 1500, taux_tva: 20 },
    ], { numero: "FA-2026-0005", est_acompte: true }),
  },
  {
    nom: "06-facture-solde-apres-acompte",
    e: entreprise, c: client,
    f: facture([
      { designation: "Développement", quantite: 10, unite: "j", prix_unitaire_ht: 500, taux_tva: 20 },
      { designation: "Livre", quantite: 2, unite: "u", prix_unitaire_ht: 50, taux_tva: 5.5 },
      { designation: "Déduction acompte FA-2026-0005 du 20/11/2026 (TVA 5.5 %)", quantite: 1, unite: "", prix_unitaire_ht: -30, taux_tva: 5.5 },
      { designation: "Déduction acompte FA-2026-0005 du 20/11/2026 (TVA 20 %)", quantite: 1, unite: "", prix_unitaire_ht: -1500, taux_tva: 20 },
    ], { numero: "FA-2026-0006" }),
  },
  {
    nom: "07-services-ue-autoliquidation",
    e: entreprise,
    c: { ...client, nom: "Brussels Consulting SRL", siren: "", tva_intra: "BE0123456749", pays: "Belgique", code_postal: "1000", ville: "Bruxelles", regime_tva: "ue_services" },
    f: facture([{ designation: "Audit Microsoft 365", quantite: 3, unite: "j", prix_unitaire_ht: 700, taux_tva: 0 }], { numero: "FA-2026-0007" }),
  },
  {
    nom: "08-biens-ue-intracom",
    e: entreprise,
    c: { ...client, nom: "Berlin IT GmbH", siren: "", tva_intra: "DE136695976", pays: "Allemagne", code_postal: "10115", ville: "Berlin", regime_tva: "ue_biens" },
    f: facture([{ designation: "Routeur configuré", quantite: 2, unite: "u", prix_unitaire_ht: 450, taux_tva: 0 }], { numero: "FA-2026-0008", nature: "biens" }),
  },
  {
    nom: "09-export-hors-ue",
    e: entreprise,
    c: { ...client, nom: "Geneva Tech SA", siren: "", tva_intra: "", pays: "Suisse", code_postal: "1201", ville: "Genève", regime_tva: "hors_ue" },
    f: facture([{ designation: "Développement application", quantite: 5, unite: "j", prix_unitaire_ht: 600, taux_tva: 0 }], { numero: "FA-2026-0009" }),
  },
];

(async () => {
  for (const x of cas) {
    const xml = genererCII({ facture: x.f, emetteur: x.e, client: x.c, origine: x.origine ?? null, dejaPaye: x.paye ?? 0 });
    const { infos, mentions } = mentionsFacture(x.f, x.e, x.c, x.origine ?? null);
    const pdf = await genererPdfFacturX({ facture: x.f, emetteur: x.e, client: x.c, infos, mentions, xml });
    writeFileSync(path.join(sortie, `${x.nom}.xml`), xml);
    writeFileSync(path.join(sortie, `${x.nom}.pdf`), pdf);
    console.log(`${x.nom} : ${pdf.length} octets`);
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
