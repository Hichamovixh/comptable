import assert from "node:assert/strict";
import { test } from "node:test";
import {
  accesCabinet, anciennete, etatCloture, filtrer, libelleExercice, libellePeriodeTva, normaliserLigne, pointsAttention,
  totaux, trier, tvaNette, urlFec, type LigneCabinet,
} from "./cabinet";

const base: LigneCabinet = normaliserLigne({
  entreprise_id: "e1", raison_sociale: "Alpha Conseil", siren: "552032534", forme_juridique: "SASU", role: "comptable",
  regime_tva: "reel_normal", regime_fiscal: "is", abonnement_valide: true, exercice_debut: "2026-01-01", exercice_fin: "2026-12-31",
  ca_ht: "1000.00", resultat: "700.00", operations_a_traiter: 1, depenses_sans_justificatif: 2, factures_brouillon: 0,
  tva_debut: "2026-03-01", tva_fin: "2026-03-31", tva_collectee: "200.00", tva_deductible: "60.00",
  precedent_debut: "2025-01-01", precedent_fin: "2025-12-31", derniere_cloture: null, derniere_activite: "2026-03-12T10:00:00+00:00",
});
const ligne = (p: Partial<LigneCabinet>): LigneCabinet => ({ ...base, ...p });

test("normalisation des numeric PostgREST", () => {
  assert.equal(base.ca_ht, 1000);
  assert.equal(base.tva_collectee, 200);
  assert.equal(normaliserLigne({ ...base, tva_collectee: null, ca_ht: null }).tva_collectee, null);
  assert.equal(normaliserLigne({ ...base, ca_ht: null }).ca_ht, 0);
  assert.equal(normaliserLigne({ ...base, exercice_debut: "2026-01-01T00:00:00" }).exercice_debut, "2026-01-01");
});

test("accès à l'espace cabinet", () => {
  assert.equal(accesCabinet([{ role: "proprietaire" }]), false);
  assert.equal(accesCabinet([{ role: "comptable" }]), true);
  assert.equal(accesCabinet([{ role: "proprietaire" }, { role: "admin" }]), true);
  assert.equal(accesCabinet([]), false);
});

test("état de clôture du dernier exercice terminé", () => {
  assert.equal(etatCloture(base), "a_cloturer");
  assert.equal(etatCloture(ligne({ derniere_cloture: "2025-12-31" })), "cloture");
  assert.equal(etatCloture(ligne({ derniere_cloture: "2024-12-31" })), "a_cloturer");
  assert.equal(etatCloture(ligne({ precedent_fin: null })), "aucun");
});

test("TVA nette et libellés de période", () => {
  assert.equal(tvaNette(base), 140);
  assert.equal(tvaNette(ligne({ tva_collectee: 10, tva_deductible: 30.5 })), -20.5);
  assert.equal(tvaNette(ligne({ tva_collectee: null, tva_deductible: null })), null);
  assert.equal(libellePeriodeTva(base), "mars 2026");
  assert.equal(libellePeriodeTva(ligne({ tva_debut: "2026-01-01", tva_fin: "2026-12-31" })), "année 2026");
  assert.equal(libellePeriodeTva(ligne({ tva_debut: null, tva_fin: null })), "Franchise");
  assert.equal(libelleExercice("2025-07-01", "2026-06-30"), "Exercice 2025-26");
  assert.equal(libelleExercice("2026-01-01", "2026-12-31"), "Exercice 2026");
});

test("points d'attention", () => {
  assert.equal(pointsAttention(base), 4); // 1 opération + 2 justificatifs + clôture N-1
  assert.equal(pointsAttention(ligne({ operations_a_traiter: 0, depenses_sans_justificatif: 0, derniere_cloture: "2025-12-31" })), 0);
});

test("tri : nombres décroissants, nom alphabétique, égalités stables", () => {
  const l = [
    ligne({ entreprise_id: "a", raison_sociale: "Zêta", ca_ht: 10 }),
    ligne({ entreprise_id: "b", raison_sociale: "Alpha", ca_ht: 500 }),
    ligne({ entreprise_id: "c", raison_sociale: "Écureuil", ca_ht: 10 }),
  ];
  assert.deepEqual(trier(l, "ca").map((x) => x.entreprise_id), ["b", "c", "a"]);
  assert.deepEqual(trier(l, "ca", "asc").map((x) => x.entreprise_id), ["c", "a", "b"]);
  assert.deepEqual(trier(l, "nom").map((x) => x.raison_sociale), ["Alpha", "Écureuil", "Zêta"]);
  const franchise = ligne({ entreprise_id: "f", tva_collectee: null });
  assert.equal(trier([franchise, base], "tva")[1].entreprise_id, "f");
  assert.deepEqual(trier([ligne({ entreprise_id: "x", derniere_activite: null }), base], "activite").map((x) => x.entreprise_id), ["e1", "x"]);
});

test("recherche et filtres", () => {
  const ok = ligne({ entreprise_id: "ok", raison_sociale: "Bêta Studio", siren: "443061841", role: "proprietaire",
    operations_a_traiter: 0, depenses_sans_justificatif: 0, derniere_cloture: "2025-12-31" });
  const l = [base, ok];
  assert.deepEqual(filtrer(l, "bêta", "toutes").map((x) => x.entreprise_id), ["ok"]);
  assert.deepEqual(filtrer(l, "443 061", "toutes").map((x) => x.entreprise_id), ["ok"]);
  assert.deepEqual(filtrer(l, "", "a_traiter").map((x) => x.entreprise_id), ["e1"]);
  assert.deepEqual(filtrer(l, "", "a_cloturer").map((x) => x.entreprise_id), ["e1"]);
  assert.deepEqual(filtrer(l, "", "comptable").map((x) => x.entreprise_id), ["e1"]);
  assert.equal(filtrer(l, "  ", "toutes").length, 2);
  assert.deepEqual(totaux(l), { entreprises: 2, aTraiter: 1, aCloturer: 1, sansJustificatif: 2, operations: 1 });
});

test("lien FEC et ancienneté", () => {
  assert.equal(urlFec("e1", "2025-01-01", "2025-12-31"), "/api/fec?entreprise=e1&debut=2025-01-01&fin=2025-12-31");
  const now = new Date("2026-03-15T12:00:00Z");
  assert.equal(anciennete(null, now), "aucune");
  assert.equal(anciennete("2026-03-15T08:00:00Z", now), "aujourd'hui");
  assert.equal(anciennete("2026-03-14T08:00:00Z", now), "hier");
  assert.equal(anciennete("2026-03-05T12:00:00Z", now), "il y a 10 jours");
  assert.equal(anciennete("2025-12-01T12:00:00Z", now), "il y a 3 mois");
  assert.equal(anciennete("2024-01-01T12:00:00Z", now), "il y a 2 ans");
});
