import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ErreurPA, type FournisseurPA, type StatutEReporting } from "@/lib/pa/types";
import { estPaysUE, type RegimeClient } from "@/lib/tva-internationale";
import {
  calculer,
  empreinte,
  type AchatSource,
  type ClientSource,
  type Declarant,
  type DonneesEReporting,
  type FactureSource,
  type PaiementSource,
} from "./calcul";
import { ajouterJoursER, periodesEchues, type PeriodeER } from "./periodes";
import { FENETRE_RATTRAPAGE_JOURS, frequenceEffective, type Frequence, type FluxEReporting, type RegimeTvaEntreprise } from "./regles";

/**
 * Orchestration de l'e-reporting avec Supabase : chargement des données, préparation (calcul puis
 * écriture par _ereporting_preparer), dépôt sur la plateforme agréée, suivi des statuts.
 * `lecteur` : client qui lit les données (session de l'utilisateur, contrôle d'accès par la RLS ; ou
 * client serveur pour la tâche quotidienne) ; `admin` : client serveur qui écrit les déclarations.
 */

export type EntrepriseER = {
  id: string;
  siren: string;
  raison_sociale: string;
  tva_intra: string;
  regime_tva: RegimeTvaEntreprise;
  tva_sur_debits: boolean;
};

export type ParametresER = { active: boolean; debut: string; frequence_transactions: string | null; frequence_paiements: string | null };

export type DeclarationER = {
  id: string;
  flux: FluxEReporting;
  debut: string;
  fin: string;
  frequence: Frequence;
  version: number;
  remplace_id: string | null;
  fournisseur: string;
  statut: "a_transmettre" | StatutEReporting;
  statut_le: string;
  donnees: DonneesEReporting;
  empreinte: string;
  nb_operations: number;
  montant_ht: number;
  montant_tva: number;
  identifiant_pa: string | null;
  historique: { statut: string; le: string; message?: string }[];
  derniere_erreur: string | null;
  tentatives: number;
  deposee_le: string | null;
};

export const COLONNES_DECLARATION =
  "id, flux, debut, fin, frequence, version, remplace_id, fournisseur, statut, statut_le, donnees, empreinte, nb_operations, montant_ht, montant_tva, identifiant_pa, historique, derniere_erreur, tentatives, deposee_le";

export const TENTATIVES_MAX_EREPORTING = 5;
const LIMITE_LIGNES = 10_000;

export type SourcesER = { factures: FactureSource[]; paiements: PaiementSource[]; achats: AchatSource[] };

export function declarant(e: EntrepriseER): Declarant {
  return { siren: e.siren, tva_intra: e.tva_intra, regime_tva: e.regime_tva, tva_sur_debits: e.tva_sur_debits };
}

export function frequences(e: EntrepriseER, p: ParametresER | null): Record<FluxEReporting, Frequence> {
  return {
    transactions: frequenceEffective(e.regime_tva, "transactions", p?.frequence_transactions),
    paiements: frequenceEffective(e.regime_tva, "paiements", p?.frequence_paiements),
  };
}

function messageDe(e: unknown): string {
  return e instanceof Error ? e.message : "Erreur inconnue";
}

// ---------------------------------------------------------------------
// Chargement des données sources
// ---------------------------------------------------------------------
type LigneFacture = {
  id: string;
  numero: string | null;
  type: "facture" | "avoir";
  est_acompte: boolean | null;
  date_emission: string | null;
  nature: "services" | "biens" | "mixte";
  total_ht: number | string;
  total_tva: number | string;
  total_ttc: number | string;
  ventilation_tva: { taux: number | string; base_ht: number | string; tva: number | string }[] | null;
  client_snapshot: Record<string, unknown> | null;
};

const COLONNES_FACTURE = "id, numero, type, est_acompte, date_emission, nature, total_ht, total_tva, total_ttc, ventilation_tva, client_snapshot";
const REGIMES: readonly RegimeClient[] = ["france", "ue_services", "ue_biens", "hors_ue"];

function clientDepuis(s: Record<string, unknown> | null): ClientSource {
  const t = (k: string) => (typeof s?.[k] === "string" ? (s[k] as string) : "");
  const regime = t("regime_tva");
  return {
    nom: t("nom") || "Client",
    est_professionnel: s?.est_professionnel !== false,
    siren: t("siren"),
    tva_intra: t("tva_intra"),
    pays: t("pays") || "France",
    regime_tva: (REGIMES as readonly string[]).includes(regime) ? (regime as RegimeClient) : "france",
  };
}

function factureDepuis(l: LigneFacture): FactureSource | null {
  if (!l.numero || !l.date_emission) return null;
  return {
    id: l.id,
    numero: l.numero,
    type: l.type,
    est_acompte: Boolean(l.est_acompte),
    date_emission: l.date_emission,
    nature: l.nature,
    total_ht: Number(l.total_ht),
    total_tva: Number(l.total_tva),
    total_ttc: Number(l.total_ttc),
    ventilation: (l.ventilation_tva ?? []).map((v) => ({ taux: Number(v.taux), base_ht: Number(v.base_ht), tva: Number(v.tva) })),
    client: clientDepuis(l.client_snapshot),
  };
}

/** Données d'une entreprise sur l'intervalle [debut, fin] (bornes incluses). */
export async function chargerSources(lecteur: SupabaseClient, entrepriseId: string, debut: string, fin: string): Promise<SourcesER> {
  const [rf, rp, ra, rr] = await Promise.all([
    lecteur
      .from("factures")
      .select(COLONNES_FACTURE)
      .eq("entreprise_id", entrepriseId)
      .eq("statut", "emise")
      .gte("date_emission", debut)
      .lte("date_emission", fin)
      .limit(LIMITE_LIGNES),
    lecteur
      .from("paiements")
      .select(`id, date_paiement, montant, factures(${COLONNES_FACTURE})`)
      .eq("entreprise_id", entrepriseId)
      .gte("date_paiement", debut)
      .lte("date_paiement", fin)
      .limit(LIMITE_LIGNES),
    lecteur
      .from("ereporting_achats_etrangers")
      .select("depense_id, origine, pays, fournisseur_tva, depenses(id, date_depense, fournisseur, libelle, montant_ht, montant_tva)")
      .eq("entreprise_id", entrepriseId)
      .limit(LIMITE_LIGNES),
    lecteur
      .from("factures_recues")
      .select("id, numero, type_document, fournisseur_nom, fournisseur_siren, fournisseur_tva, date_emission, total_ht, total_tva, taux_change_applique, depense_id, depenses(date_depense, montant_ht, montant_tva)")
      .eq("entreprise_id", entrepriseId)
      .eq("statut", "acceptee")
      .eq("fournisseur_siren", "")
      .neq("fournisseur_tva", "")
      .limit(LIMITE_LIGNES),
  ]);
  for (const r of [rf, rp, ra, rr]) if (r.error) throw new Error(r.error.message);

  const factures = ((rf.data ?? []) as unknown as LigneFacture[]).map(factureDepuis).filter((f): f is FactureSource => f !== null);

  type LignePaiement = { id: string; date_paiement: string; montant: number | string; factures: LigneFacture | null };
  const paiements = ((rp.data ?? []) as unknown as LignePaiement[])
    .map((p): PaiementSource | null => {
      const f = p.factures ? factureDepuis(p.factures) : null;
      return f ? { id: p.id, date: p.date_paiement, montant: Number(p.montant), facture: f } : null;
    })
    .filter((p): p is PaiementSource => p !== null);

  type LigneAchat = {
    depense_id: string;
    origine: "ue" | "hors_ue";
    pays: string;
    fournisseur_tva: string;
    depenses: { id: string; date_depense: string; fournisseur: string; libelle: string; montant_ht: number | string; montant_tva: number | string } | null;
  };
  const achats: AchatSource[] = [];
  const depensesVues = new Set<string>();
  for (const a of (ra.data ?? []) as unknown as LigneAchat[]) {
    const d = a.depenses;
    if (!d || d.date_depense < debut || d.date_depense > fin) continue;
    depensesVues.add(d.id);
    achats.push({
      id: d.id,
      date: d.date_depense,
      reference: `D-${d.id.slice(0, 8)}`,
      fournisseur: d.fournisseur,
      pays: a.pays,
      origine: a.origine,
      tva_fournisseur: a.fournisseur_tva,
      total_ht: Number(d.montant_ht),
      total_tva: Number(d.montant_tva),
    });
  }

  // Factures reçues de fournisseurs étrangers (identifiés par un numéro de TVA non français, sans SIREN)
  type LigneRecue = {
    id: string;
    numero: string;
    type_document: string;
    fournisseur_nom: string;
    fournisseur_tva: string;
    date_emission: string | null;
    total_ht: number | string | null;
    total_tva: number | string | null;
    taux_change_applique: number | string | null;
    depense_id: string | null;
    depenses: { date_depense: string; montant_ht: number | string; montant_tva: number | string } | null;
  };
  for (const r of (rr.data ?? []) as unknown as LigneRecue[]) {
    const prefixe = r.fournisseur_tva.slice(0, 2).toUpperCase();
    if (!/^[A-Z]{2}$/.test(prefixe) || prefixe === "FR") continue;
    if (r.depense_id && depensesVues.has(r.depense_id)) continue;
    const pays = prefixe === "EL" ? "GR" : prefixe;
    const origine = estPaysUE(pays) ? "ue" : "hors_ue";
    let date: string | null;
    let ht: number;
    let tva: number;
    if (r.depenses) {
      date = r.depenses.date_depense;
      ht = Number(r.depenses.montant_ht);
      tva = Number(r.depenses.montant_tva);
    } else if (r.type_document === "381" && r.total_ht !== null && r.total_tva !== null) {
      const taux = r.taux_change_applique === null ? 1 : Number(r.taux_change_applique);
      date = r.date_emission;
      ht = -Math.round(Math.abs(Number(r.total_ht)) * taux * 100) / 100;
      tva = -Math.round(Math.abs(Number(r.total_tva)) * taux * 100) / 100;
    } else {
      continue;
    }
    if (!date || date < debut || date > fin) continue;
    achats.push({
      id: r.id,
      date,
      reference: r.numero,
      fournisseur: r.fournisseur_nom,
      pays,
      origine,
      tva_fournisseur: r.fournisseur_tva,
      total_ht: ht,
      total_tva: tva,
    });
  }
  return { factures, paiements, achats };
}

// ---------------------------------------------------------------------
// Préparation, dépôt, statuts
// ---------------------------------------------------------------------
export function calculerPeriode(e: EntrepriseER, flux: FluxEReporting, periode: PeriodeER, sources: SourcesER): DonneesEReporting {
  return calculer(flux, periode, declarant(e), sources);
}

/** Écrit (ou met à jour) la déclaration de la période ; renvoie son identifiant, ou null si la période est vide. */
export async function enregistrerPreparation(
  admin: SupabaseClient,
  fournisseurNom: string,
  e: EntrepriseER,
  flux: FluxEReporting,
  periode: PeriodeER,
  donnees: DonneesEReporting,
  rectifier: boolean,
): Promise<string | null> {
  const { data, error } = await admin.rpc("_ereporting_preparer", {
    p_entreprise: e.id,
    p_flux: flux,
    p_debut: periode.debut,
    p_fin: periode.fin,
    p_frequence: periode.frequence,
    p_fournisseur: fournisseurNom,
    p_donnees: donnees,
    p_empreinte: empreinte(donnees),
    p_nb: donnees.totaux.nb_operations,
    p_ht: donnees.totaux.montant_ht,
    p_tva: donnees.totaux.montant_tva,
    p_rectifier: rectifier,
  });
  if (error) throw new Error(error.message);
  return (data as string | null) ?? null;
}

/** Dépôt d'une déclaration « à transmettre » ; l'issue (identifiant ou erreur) est écrite en base. */
export async function deposerDeclaration(admin: SupabaseClient, fournisseur: FournisseurPA, e: EntrepriseER, declarationId: string): Promise<string> {
  const { data, error } = await admin.from("ereporting_declarations").select(COLONNES_DECLARATION).eq("id", declarationId).eq("entreprise_id", e.id).maybeSingle();
  if (error) throw new Error(error.message);
  const d = data as DeclarationER | null;
  if (!d) throw new Error("Déclaration introuvable");
  if (d.statut !== "a_transmettre") throw new Error("Déclaration déjà transmise");
  if (d.fournisseur !== fournisseur.nom) throw new Error("Déclaration préparée pour une autre plateforme que celle configurée");
  let remplace: string | undefined;
  if (d.remplace_id) {
    const { data: r } = await admin.from("ereporting_declarations").select("identifiant_pa").eq("id", d.remplace_id).maybeSingle();
    remplace = (r as { identifiant_pa: string | null } | null)?.identifiant_pa ?? undefined;
  }
  try {
    const res = await fournisseur.deposerEReporting({
      idempotence: d.id,
      flux: d.flux,
      periode: { debut: d.debut, fin: d.fin },
      version: d.version,
      ...(remplace ? { remplace } : {}),
      declarant: { siren: e.siren, nom: e.raison_sociale },
      donnees: d.donnees as unknown as Record<string, unknown>,
    });
    const { error: eDepot } = await admin.rpc("_ereporting_enregistrer_depot", {
      p_declaration: d.id, p_identifiant: res.identifiant, p_statut: res.statut, p_le: res.le,
    });
    if (eDepot) throw new Error(eDepot.message);
    return `Déclaration déposée sur ${fournisseur.simulation ? "la plateforme simulée" : fournisseur.libelle}`;
  } catch (err) {
    const definitif = err instanceof ErreurPA && err.definitive;
    const message = messageDe(err);
    const { error: eEchec } = await admin.rpc("_ereporting_echec_depot", { p_declaration: d.id, p_message: message, p_definitif: definitif });
    if (eEchec) console.error("E-reporting : enregistrement de l'échec de dépôt", eEchec.message);
    throw new ErreurPA(
      definitif ? `Déclaration rejetée : ${message}` : `Transmission non aboutie (nouvel essai automatique) : ${message}`,
      err instanceof ErreurPA ? err.nature : "reponse",
      definitif,
    );
  }
}

/** Statuts connus de la plateforme → historique en base ; renvoie le nombre de nouveaux statuts. */
export async function actualiserDeclaration(admin: SupabaseClient, fournisseur: FournisseurPA, d: { id: string; identifiant_pa: string }): Promise<number> {
  const etat = await fournisseur.consulterEReporting(d.identifiant_pa);
  const evenements = etat.historique.length ? etat.historique : [{ statut: etat.statut, le: etat.le, message: etat.message }];
  let n = 0;
  for (const ev of evenements) {
    const { data: nouveau, error } = await admin.rpc("_ereporting_maj_statut", {
      p_declaration: d.id, p_statut: ev.statut, p_le: ev.le, p_message: ev.message ?? null, p_evenement: null,
    });
    if (error) throw new Error(error.message);
    if (nouveau) n++;
  }
  return n;
}

// ---------------------------------------------------------------------
// Tâche quotidienne
// ---------------------------------------------------------------------
export type BilanEReporting = { declarations_preparees: number; declarations_deposees: number; statuts_mis_a_jour: number; erreurs: string[] };

/**
 * Pour chaque entreprise ayant activé l'e-reporting et la facture électronique : prépare et dépose
 * les périodes échues (depuis la date de début choisie, dans la fenêtre de rattrapage) qui n'ont pas
 * encore été transmises, reprend les dépôts en échec technique, puis actualise les statuts en attente.
 * Une période déjà transmise n'est jamais rectifiée automatiquement (bouton « Retransmettre »).
 */
export async function synchroniserEReporting(admin: SupabaseClient, fournisseur: FournisseurPA, aujourdhui: string, limiteEntreprises = 200): Promise<BilanEReporting> {
  const bilan: BilanEReporting = { declarations_preparees: 0, declarations_deposees: 0, statuts_mis_a_jour: 0, erreurs: [] };
  const { data: params, error } = await admin
    .from("ereporting_parametres")
    .select("entreprise_id, active, debut, frequence_transactions, frequence_paiements")
    .eq("active", true)
    .lte("debut", aujourdhui)
    .limit(limiteEntreprises);
  if (error) {
    bilan.erreurs.push(`paramètres : ${error.message}`);
    return bilan;
  }
  for (const p of (params ?? []) as (ParametresER & { entreprise_id: string })[]) {
    try {
      const [{ data: pa }, { data: ent, error: eEnt }] = await Promise.all([
        admin.from("pa_parametres").select("active").eq("entreprise_id", p.entreprise_id).maybeSingle(),
        admin.from("entreprises").select("id, siren, raison_sociale, tva_intra, regime_tva, tva_sur_debits").eq("id", p.entreprise_id).single(),
      ]);
      if (eEnt) throw new Error(eEnt.message);
      if (!(pa as { active: boolean } | null)?.active) continue;
      const e = ent as EntrepriseER;
      const depuis = [p.debut, ajouterJoursER(aujourdhui, -FENETRE_RATTRAPAGE_JOURS)].sort().at(-1) ?? p.debut;
      const f = frequences(e, p);
      const parFlux = (["transactions", "paiements"] as const).map((flux) => ({ flux, periodes: periodesEchues(depuis, aujourdhui, f[flux]) }));
      const toutes = parFlux.flatMap((x) => x.periodes);
      if (toutes.length === 0) continue;
      const debutFenetre = toutes.map((x) => x.debut).sort()[0];
      const finFenetre = toutes.map((x) => x.fin).sort().at(-1) ?? aujourdhui;

      const { data: existantes, error: eEx } = await admin
        .from("ereporting_declarations")
        .select("id, flux, debut, version, statut, tentatives, fournisseur")
        .eq("entreprise_id", e.id)
        .gte("debut", debutFenetre)
        .order("version", { ascending: false });
      if (eEx) throw new Error(eEx.message);
      const derniere = new Map<string, { id: string; statut: string; tentatives: number; fournisseur: string }>();
      for (const d of (existantes ?? []) as { id: string; flux: string; debut: string; statut: string; tentatives: number; fournisseur: string }[]) {
        const cle = `${d.flux}|${d.debut}`;
        if (!derniere.has(cle)) derniere.set(cle, d);
      }
      let sources: SourcesER | null = null;
      for (const { flux, periodes } of parFlux) {
        for (const periode of periodes) {
          const d = derniere.get(`${flux}|${periode.debut}`);
          if (d && d.statut !== "a_transmettre") continue;
          if (d && d.tentatives >= TENTATIVES_MAX_EREPORTING) continue;
          try {
            sources ??= await chargerSources(admin, e.id, debutFenetre, finFenetre);
            const id = await enregistrerPreparation(admin, fournisseur.nom, e, flux, periode, calculerPeriode(e, flux, periode, sources), false);
            if (!id) continue;
            if (!d) bilan.declarations_preparees++;
            await deposerDeclaration(admin, fournisseur, e, id);
            bilan.declarations_deposees++;
          } catch (err) {
            bilan.erreurs.push(`${e.siren} ${flux} ${periode.debut} : ${messageDe(err)}`);
          }
        }
      }
    } catch (err) {
      bilan.erreurs.push(`entreprise ${p.entreprise_id} : ${messageDe(err)}`);
    }
  }

  const { data: enCours, error: eCours } = await admin
    .from("ereporting_declarations")
    .select("id, identifiant_pa")
    .eq("fournisseur", fournisseur.nom)
    .eq("statut", "deposee")
    .not("identifiant_pa", "is", null)
    .order("updated_at")
    .limit(500);
  if (eCours) bilan.erreurs.push(`statuts : ${eCours.message}`);
  for (const d of (enCours ?? []) as { id: string; identifiant_pa: string }[]) {
    try {
      bilan.statuts_mis_a_jour += await actualiserDeclaration(admin, fournisseur, d);
    } catch (err) {
      bilan.erreurs.push(`statut ${d.identifiant_pa} : ${messageDe(err)}`);
    }
  }
  return bilan;
}
