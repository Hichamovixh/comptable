import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { compteParDefaut } from "./banque/comptes";
import { listerComptesBancaires, listerDepensesOuvertes, listerFacturesOuvertes } from "./banque/requetes";
import { compteDeResultat, type Solde } from "./etats";
import { ajouterJours, arrondi2, aujourdhui } from "./format";
import { occurrences, type Frequence } from "./recurrence";
import { projeterTresorerie, type Mouvement } from "./tresorerie";
import type { CompteBancaire, Entreprise } from "./types";

const iso = (a: number, m: number, j: number) => new Date(Date.UTC(a, m - 1, j)).toISOString().slice(0, 10);

/** CA HT et encaissements des 12 derniers mois + mêmes mois de l'année précédente. */
export async function chargerCA(supabase: SupabaseClient, entrepriseId: string) {
  const jour = aujourdhui();
  const a = Number(jour.slice(0, 4)), m = Number(jour.slice(5, 7));
  const debut = iso(a, m - 11, 1);
  const debutN1 = iso(a - 1, m - 11, 1);
  const [{ data: actuel }, { data: precedent }] = await Promise.all([
    supabase.rpc("ca_mensuel", { p_entreprise: entrepriseId, p_debut: debut, p_fin: jour }),
    supabase.rpc("ca_mensuel", { p_entreprise: entrepriseId, p_debut: debutN1, p_fin: iso(a - 1, m + 1, 0) }),
  ]);
  type L = { mois: string; ca_ht: number; encaisse: number };
  const A = (actuel ?? []) as L[], P = (precedent ?? []) as L[];
  return {
    mois: A.map((x) => x.mois),
    actuel: A.map((x) => Number(x.ca_ht)),
    precedent: A.map((_, i) => Number(P[i]?.ca_ht ?? 0)),
    total12: arrondi2(A.reduce((t, x) => t + Number(x.ca_ht), 0)),
    totalN1: arrondi2(P.reduce((t, x) => t + Number(x.ca_ht), 0)),
  };
}

/** TVA nette (collectée encaissée − déductible payée) d'une période. */
async function tvaNette(supabase: SupabaseClient, entrepriseId: string, debut: string, fin: string): Promise<number> {
  const { data } = await supabase.rpc("synthese_tva", { p_entreprise: entrepriseId, p_debut: debut, p_fin: fin });
  return ((data ?? []) as { sens: string; tva: number }[]).reduce((t, l) => t + (l.sens === "collectee" ? Number(l.tva) : -Number(l.tva)), 0);
}

/**
 * Prévision de trésorerie, consolidée (tous les comptes bancaires et la caisse) ou limitée à un compte bancaire
 * (`compteId`) : ce compte reçoit les factures qui lui sont affectées ; le compte par défaut reçoit en plus
 * toutes les factures sans compte choisi et les autres flux (récurrences, fournisseurs, impôts, charges courantes).
 */
export async function chargerPrevision(supabase: SupabaseClient, e: Entreprise, horizonJours = 90, compteId?: string | null) {
  const jour = aujourdhui();
  const fin = ajouterJours(jour, horizonJours);
  const a = Number(jour.slice(0, 4)), m = Number(jour.slice(5, 7)), j = Number(jour.slice(8, 10));
  const il90 = ajouterJours(jour, -90);

  const [{ data: soldes }, facturesToutes, depensesToutes, { data: modeles }, { data: payees }, { data: remu }, comptesBancaires] = await Promise.all([
    supabase.rpc("soldes", { p_entreprise: e.id, p_debut: "1900-01-01", p_fin: jour }),
    listerFacturesOuvertes(supabase, e.id),
    listerDepensesOuvertes(supabase, e.id),
    supabase.from("modeles_recurrents").select("nom, objet, total_ttc, prochaine_date, frequence, jour, fin").eq("entreprise_id", e.id).eq("actif", true),
    supabase.from("depenses").select("montant_ttc").eq("entreprise_id", e.id).gte("date_paiement", il90).lte("date_paiement", jour),
    supabase.from("ecritures_od").select("montant").eq("entreprise_id", e.id).in("compte_debit", ["641000", "645000"]).gte("date_ecriture", il90).lte("date_ecriture", jour),
    listerComptesBancaires(supabase, e.id),
  ]);

  const lignesSoldes = (soldes ?? []) as Solde[];
  const soldeDe = (num: string) => lignesSoldes.filter((s) => s.compte_num === num).reduce((t, s) => t + Number(s.debit) - Number(s.credit), 0);
  const soldesBancaires: { compte: CompteBancaire; solde: number }[] = comptesBancaires
    .map((c) => ({ compte: c, solde: arrondi2(soldeDe(c.compte_num)) }))
    .filter((x) => !x.compte.archive || Math.abs(x.solde) >= 0.005);
  const compte = compteId ? comptesBancaires.find((c) => c.id === compteId) ?? null : null;
  const defaut = compteParDefaut(comptesBancaires);
  // Flux non affectés à un compte : compte par défaut (ou vue consolidée)
  const fluxGeneraux = !compte || compte.par_defaut;
  const factures = compte ? facturesToutes.filter((f) => (f.compte_bancaire_id ?? defaut?.id) === compte.id) : facturesToutes;
  const depenses = fluxGeneraux ? depensesToutes : [];

  const solde = compte
    ? soldeDe(compte.compte_num)
    : lignesSoldes.filter((s) => /^5(12|3)/.test(s.compte_num)).reduce((t, s) => t + Number(s.debit) - Number(s.credit), 0);
  const mouvements: Mouvement[] = [];

  for (const f of factures) {
    mouvements.push({ date: f.echeance ?? ajouterJours(f.date_emission, e.delai_paiement_jours), montant: f.reste, libelle: `${f.numero} — ${f.client}`, categorie: "client" });
  }

  for (const r of (fluxGeneraux ? modeles ?? [] : []) as { nom: string; objet: string; total_ttc: number; prochaine_date: string; frequence: Frequence; jour: number; fin: string | null }[]) {
    for (const d of occurrences(r.prochaine_date, r.frequence, r.jour, fin, r.fin)) {
      mouvements.push({ date: ajouterJours(d, e.delai_paiement_jours), montant: Number(r.total_ttc), libelle: `${r.nom || r.objet} (récurrente)`, categorie: "recurrent" });
    }
  }
  for (const d of depenses) {
    mouvements.push({ date: ajouterJours(d.date_depense, 30), montant: -d.ttc, libelle: `${d.fournisseur} (non payée)`, categorie: "fournisseur" });
  }

  // TVA
  if (!fluxGeneraux) {
    // Compte secondaire : aucune échéance fiscale imputée
  } else if (e.regime_tva === "reel_normal") {
    const moisPrec = { debut: iso(a, m - 1, 1), fin: iso(a, m, 0) };
    if (j < 19) {
      const t = await tvaNette(supabase, e.id, moisPrec.debut, moisPrec.fin);
      if (t > 0) mouvements.push({ date: iso(a, m, 19), montant: -t, libelle: `TVA de ${moisPrec.debut.slice(5, 7)}/${moisPrec.debut.slice(0, 4)}`, categorie: "fiscal" });
    }
    const t = await tvaNette(supabase, e.id, iso(a, m, 1), jour);
    if (t > 0) mouvements.push({ date: iso(a, m + 1, 19), montant: -t, libelle: "TVA du mois en cours (à date)", categorie: "fiscal" });
  } else if (e.regime_tva === "reel_simplifie") {
    const tvaN1 = await tvaNette(supabase, e.id, iso(a - 1, 1, 1), iso(a - 1, 12, 31));
    if (tvaN1 > 1000) {
      for (const [d, k, lib] of [[iso(a, 7, 24), 0.55, "Acompte TVA de juillet"], [iso(a, 12, 24), 0.4, "Acompte TVA de décembre"], [iso(a + 1, 7, 24), 0.55, "Acompte TVA de juillet"]] as const) {
        if (d >= jour && d <= fin) mouvements.push({ date: d, montant: -arrondi2(tvaN1 * k), libelle: `${lib} (estimation)`, categorie: "fiscal" });
      }
    }
  }

  // Acomptes d'IS : 25 % de l'IS de l'exercice précédent s'il dépasse 3 000 €
  if (fluxGeneraux && e.regime_fiscal === "is") {
    const { data: sN1 } = await supabase.rpc("soldes", { p_entreprise: e.id, p_debut: iso(a - 1, 1, 1), p_fin: iso(a - 1, 12, 31) });
    const isN1 = compteDeResultat((sN1 ?? []) as Solde[]).impot;
    if (isN1 > 3000) {
      for (const an of [a, a + 1]) for (const mm of [3, 6, 9, 12]) {
        const d = iso(an, mm, 15);
        if (d >= jour && d <= fin) mouvements.push({ date: d, montant: -arrondi2(isN1 / 4), libelle: "Acompte d'impôt sur les sociétés", categorie: "fiscal" });
      }
    }
  }

  const depensesPayees = ((payees ?? []) as { montant_ttc: number }[]).reduce((t, x) => t + Number(x.montant_ttc), 0);
  const remuneration = ((remu ?? []) as { montant: number }[]).reduce((t, x) => t + Number(x.montant), 0);
  const chargesMensuelles = fluxGeneraux ? arrondi2((depensesPayees + remuneration) / 3) : 0;

  return {
    ...projeterTresorerie({ aujourdhui: jour, solde, mouvements, chargesMensuelles, horizonJours }),
    chargesMensuelles,
    soldeInitial: arrondi2(solde),
    soldesBancaires,
    compte,
  };
}
