import assert from "node:assert/strict";
import { test } from "node:test";
import {
  calculer,
  calculerPaiements,
  calculerTransactions,
  classerVente,
  empreinte,
  paysClient,
  type AchatSource,
  type ClientSource,
  type Declarant,
  type FactureSource,
} from "./calcul";
import { periodeContenant } from "./periodes";

const DECLARANT: Declarant = { siren: "552032534", tva_intra: "FR40552032534", regime_tva: "reel_normal", tva_sur_debits: false };
const OCTOBRE = periodeContenant("2027-10-15", "mensuelle");

const PARTICULIER: ClientSource = { nom: "Jean Martin", est_professionnel: false, siren: "", tva_intra: "", pays: "France", regime_tva: "france" };
const PRO_FR: ClientSource = { nom: "ACME", est_professionnel: true, siren: "732829320", tva_intra: "FR12732829320", pays: "France", regime_tva: "france" };
const PRO_DE: ClientSource = { nom: "Muster GmbH", est_professionnel: true, siren: "", tva_intra: "DE123456789", pays: "Allemagne", regime_tva: "ue_services" };
const PRO_US: ClientSource = { nom: "Acme Inc", est_professionnel: true, siren: "", tva_intra: "", pays: "Etats-Unis", regime_tva: "hors_ue" };

let n = 0;
function facture(client: ClientSource, date: string, lignes: [number, number][], options: Partial<FactureSource> = {}): FactureSource {
  n++;
  const ventilation = lignes.map(([base, taux]) => ({ taux, base_ht: base, tva: Math.round(base * taux) / 100 }));
  const ht = ventilation.reduce((s, v) => s + v.base_ht, 0);
  const tva = ventilation.reduce((s, v) => s + v.tva, 0);
  return {
    id: `f${n}`, numero: `FA-${n}`, type: "facture", est_acompte: false, date_emission: date, nature: "services",
    total_ht: ht, total_tva: tva, total_ttc: Math.round((ht + tva) * 100) / 100, ventilation, client, ...options,
  };
}

test("classement : facture électronique, particulier, UE, hors UE, professionnel sans SIREN", () => {
  assert.equal(classerVente(PRO_FR).categorie, "facture_electronique");
  assert.equal(classerVente(PARTICULIER).categorie, "b2c");
  assert.equal(classerVente(PRO_DE).categorie, "b2b_ue");
  assert.equal(classerVente(PRO_US).categorie, "b2b_hors_ue");
  assert.equal(classerVente({ ...PRO_US, est_professionnel: false }).categorie, "b2c", "particulier étranger");
  const sansSiren = classerVente({ ...PRO_FR, siren: "" });
  assert.equal(sansSiren.categorie, "b2c");
  assert.match(sansSiren.alerte ?? "", /sans SIREN/);
  assert.equal(paysClient(PRO_DE), "DE");
  assert.equal(paysClient(PRO_US), "US");
  assert.equal(paysClient({ tva_intra: "EL123456789", pays: "" }), "GR");
});

test("transactions : B2C agrégé par jour, nature et taux ; international en détail ; facture électronique exclue", () => {
  const factures = [
    facture(PARTICULIER, "2027-10-03", [[100, 20], [10, 5.5]]),
    facture(PARTICULIER, "2027-10-03", [[50, 20]]),
    facture(PARTICULIER, "2027-10-03", [[20, 20]], { type: "avoir" }),
    facture(PARTICULIER, "2027-10-04", [[30, 20]], { nature: "biens" }),
    facture(PRO_FR, "2027-10-05", [[1000, 20]]),
    facture(PRO_DE, "2027-10-06", [[500, 0]]),
    facture(PRO_US, "2027-10-07", [[800, 0]], { nature: "biens" }),
    facture(PRO_DE, "2027-10-08", [[100, 0]], { type: "avoir" }),
    facture(PARTICULIER, "2027-11-01", [[999, 20]]),
  ];
  const achats: AchatSource[] = [
    { id: "a1", date: "2027-10-10", reference: "D-1", fournisseur: "Cloud GmbH", pays: "DE", origine: "ue", tva_fournisseur: "", total_ht: 40, total_tva: 0 },
    { id: "a2", date: "2027-09-30", reference: "D-0", fournisseur: "Hors période", pays: "US", origine: "hors_ue", tva_fournisseur: "", total_ht: 10, total_tva: 0 },
  ];
  const d = calculerTransactions(OCTOBRE, DECLARANT, factures, achats);
  assert.equal(d.format, "compta-ereporting/1");
  assert.deepEqual(d.ventes_b2c, [
    { date: "2027-10-03", nature: "services", categorie_tva: "S", taux: 5.5, base_ht: 10, tva: 0.55, nb_documents: 1 },
    { date: "2027-10-03", nature: "services", categorie_tva: "S", taux: 20, base_ht: 130, tva: 26, nb_documents: 3 },
    { date: "2027-10-04", nature: "biens", categorie_tva: "S", taux: 20, base_ht: 30, tva: 6, nb_documents: 1 },
  ]);
  assert.deepEqual(d.ventes_international.map((v) => [v.categorie, v.type_document, v.client.pays, v.ventilation[0].categorie_tva]), [
    ["b2b_ue", "380", "DE", "AE"],
    ["b2b_hors_ue", "380", "US", "G"],
    ["b2b_ue", "381", "DE", "AE"],
  ]);
  assert.deepEqual(d.achats_international.map((a) => [a.categorie, a.reference]), [["achat_ue", "D-1"]]);
  assert.deepEqual(d.totaux, { nb_operations: 4 + 3 + 1, montant_ht: 170 + 500 + 800 - 100 + 40, montant_tva: 32.55 });
  assert.deepEqual(d.alertes, ["Achat D-1 : fournisseur de l'UE sans numéro de TVA intracommunautaire"]);
});

test("transactions : franchise en base (catégorie E) et période sans opération", () => {
  const d = calculerTransactions(OCTOBRE, { ...DECLARANT, regime_tva: "franchise" }, [facture(PARTICULIER, "2027-10-03", [[100, 0]])], []);
  assert.equal(d.ventes_b2c[0].categorie_tva, "E");
  const vide = calculerTransactions(OCTOBRE, DECLARANT, [facture(PRO_FR, "2027-10-05", [[1000, 20]])], []);
  assert.deepEqual(vide.totaux, { nb_operations: 0, montant_ht: 0, montant_tva: 0 });
});

test("paiements : services B2C encaissés, prorata par taux au centime, exclusions", () => {
  const mixte = facture(PARTICULIER, "2027-09-20", [[100, 20], [100, 10]]);
  const biens = facture(PARTICULIER, "2027-09-20", [[100, 20]], { nature: "biens" });
  const pro = facture(PRO_FR, "2027-09-20", [[100, 20]]);
  const intl = facture(PRO_DE, "2027-09-20", [[100, 0]]);
  const avoir = facture(PARTICULIER, "2027-09-25", [[10, 20]], { type: "avoir" });
  const paiements = [
    { id: "p1", date: "2027-10-02", montant: 100, facture: mixte },
    { id: "p2", date: "2027-10-02", montant: 130, facture: mixte },
    { id: "p3", date: "2027-10-02", montant: 120, facture: biens },
    { id: "p4", date: "2027-10-02", montant: 120, facture: pro },
    { id: "p5", date: "2027-10-02", montant: 100, facture: intl },
    { id: "p6", date: "2027-10-03", montant: 12, facture: avoir },
    { id: "p7", date: "2027-11-01", montant: 1, facture: mixte },
  ];
  const d = calculerPaiements(OCTOBRE, DECLARANT, paiements);
  assert.deepEqual(d.encaissements_b2c, [
    { date: "2027-10-02", taux: 10, montant_encaisse: 110, base_ht: 100, tva: 10, nb_paiements: 2 },
    { date: "2027-10-02", taux: 20, montant_encaisse: 120, base_ht: 100, tva: 20, nb_paiements: 2 },
    { date: "2027-10-03", taux: 20, montant_encaisse: -12, base_ht: -10, tva: -2, nb_paiements: 1 },
  ]);
  assert.equal(d.totaux.nb_operations, 3);
  assert.equal(d.totaux.montant_ht + d.totaux.montant_tva, 218, "somme exacte des encaissements (100 + 130 − 12)");
  assert.equal(calculerPaiements(OCTOBRE, { ...DECLARANT, tva_sur_debits: true }, paiements).totaux.nb_operations, 0, "TVA sur les débits");
  assert.equal(calculerPaiements(OCTOBRE, { ...DECLARANT, regime_tva: "franchise" }, paiements).totaux.nb_operations, 0, "franchise en base");
});

test("empreinte : stable, indépendante de l'ordre des clés, sensible au contenu", () => {
  const f = [facture(PARTICULIER, "2027-10-03", [[100, 20]])];
  const a = calculer("transactions", OCTOBRE, DECLARANT, { factures: f, paiements: [], achats: [] });
  const b = JSON.parse(JSON.stringify(a), (_, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).reverse()) : v));
  assert.match(empreinte(a), /^[0-9a-f]{64}$/);
  assert.equal(empreinte(a), empreinte(b));
  const c = calculer("transactions", OCTOBRE, DECLARANT, { factures: [facture(PARTICULIER, "2027-10-03", [[101, 20]])], paiements: [], achats: [] });
  assert.notEqual(empreinte(a), empreinte(c));
});
