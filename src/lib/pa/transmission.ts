import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { exemplaireFacturX, type FactureArchivable } from "@/lib/facturx/archive";
import { nomFichierFacture } from "@/lib/facturx/chemin";
import { partiesFacture } from "@/lib/mentions";
import { cleSecreteConfiguree, supabaseAdmin } from "@/lib/supabase/admin";
import type { Client, Entreprise } from "@/lib/types";
import { consommerUsage } from "@/lib/usage";
import { ErreurPA, statutFinal, type FournisseurPA, type StatutPA, type TypeDocument } from "./types";

type LigneFacture = FactureArchivable & { clients: Client; entreprises: Entreprise };

const SELECTION_FACTURE = "*, clients(*), entreprises(*), origine:facture_origine_id(numero, date_emission)";
const TENTATIVES_MAX = 5;

function messageDe(e: unknown): string {
  return e instanceof Error ? e.message : "Erreur inconnue";
}

/**
 * Dépôt effectif d'une transmission « a_deposer » : destinataire recherché dans l'annuaire, Factur-X
 * archivé (ou généré) puis déposé ; identifiant et premier statut enregistrés par le serveur.
 * `lecteur` : client qui a lu la facture (session de l'utilisateur, ou client serveur pour la reprise).
 */
async function deposer(
  admin: SupabaseClient,
  lecteur: SupabaseClient,
  fournisseur: FournisseurPA,
  transmissionId: string,
  f: LigneFacture,
): Promise<{ statut: StatutPA; message: string }> {
  try {
    const { emetteur, client } = partiesFacture(f, f.entreprises, f.clients);
    const siren = (client.siren ?? "").replace(/\s/g, "");
    if (!/^\d{9}$/.test(siren)) {
      throw new ErreurPA("Client sans SIREN : facture hors du champ de la facture électronique (e-reporting)", "validation", true);
    }
    const destinataire = await fournisseur.rechercherDestinataire(siren);
    if (!destinataire) {
      throw new ErreurPA(`Le client (SIREN ${siren}) n'est pas encore dans l'annuaire de la facture électronique : réessayez plus tard ou envoyez-la autrement`, "introuvable", false);
    }
    const pdf = await exemplaireFacturX(lecteur, f, f.entreprises, f.clients);
    const typeDocument: TypeDocument = f.type === "avoir" ? "381" : f.est_acompte ? "386" : "380";
    const res = await fournisseur.deposerFacture({
      idempotence: transmissionId,
      numero: String(f.numero),
      typeDocument,
      dateEmission: String(f.date_emission),
      montantTtc: Number(f.total_ttc),
      emetteur: { siren: emetteur.siren, nom: emetteur.raison_sociale },
      destinataire: { siren, adresse: destinataire.adresse, nom: destinataire.nom || client.nom },
      fichier: { contenu: pdf, nom: nomFichierFacture(String(f.numero), "pdf"), type: "application/pdf" },
    });
    const { error } = await admin.rpc("_pa_enregistrer_depot", {
      p_transmission: transmissionId,
      p_identifiant: res.identifiant,
      p_statut: res.statut === "a_deposer" ? "deposee" : res.statut,
      p_le: res.le,
    });
    if (error) throw new Error(error.message);
    return { statut: res.statut, message: `Facture déposée sur ${fournisseur.simulation ? "la plateforme simulée" : fournisseur.libelle}` };
  } catch (e) {
    const definitif = e instanceof ErreurPA && e.definitive;
    const message = messageDe(e);
    const { error } = await admin.rpc("_pa_echec_depot", { p_transmission: transmissionId, p_message: message, p_definitif: definitif });
    if (error) console.error("PA : enregistrement de l'échec de dépôt", error.message);
    throw new ErreurPA(definitif ? `Transmission rejetée : ${message}` : `Transmission non aboutie (nouvel essai possible) : ${message}`, e instanceof ErreurPA ? e.nature : "reponse", definitif);
  }
}

/**
 * Transmission d'une facture émise, à la demande d'un utilisateur. Le contrôle d'accès est fait par
 * la session (lecture RLS, puis demander_transmission_pa : rôle en écriture, facture émise, une
 * seule transmission vivante) ; le serveur fait ensuite le dépôt et écrit les statuts.
 */
export async function transmettreFacture(
  supabase: SupabaseClient,
  fournisseur: FournisseurPA,
  entrepriseId: string,
  factureId: string,
): Promise<string> {
  if (!cleSecreteConfiguree()) throw new Error("Transmission indisponible : SUPABASE_SECRET_KEY non configurée sur le serveur");
  const { data, error } = await supabase.from("factures").select(SELECTION_FACTURE).eq("id", factureId).eq("entreprise_id", entrepriseId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Facture introuvable");
  const f = data as LigneFacture;
  if (f.statut !== "emise" || !f.numero) throw new Error("Seule une facture émise peut être transmise");

  const { data: tid, error: e1 } = await supabase.rpc("demander_transmission_pa", { p_facture: f.id, p_fournisseur: fournisseur.nom });
  if (e1) throw new Error(e1.message);
  await consommerUsage(supabase, entrepriseId, "transmission_pa");
  const { message } = await deposer(supabaseAdmin(), supabase, fournisseur, String(tid), f);
  return message;
}

/** Statuts connus de la plateforme pour une transmission → historique en base ; renvoie le nombre de nouveaux statuts. */
async function appliquerEtat(admin: SupabaseClient, fournisseur: FournisseurPA, t: { id: string; identifiant_pa: string }): Promise<number> {
  const etat = await fournisseur.consulterStatut(t.identifiant_pa);
  const evenements = etat.historique.length ? etat.historique : [{ statut: etat.statut, le: etat.le, message: etat.message }];
  let n = 0;
  for (const ev of evenements) {
    if (ev.statut === "a_deposer") continue;
    const { data: nouveau, error } = await admin.rpc("_pa_maj_statut", {
      p_transmission: t.id, p_statut: ev.statut, p_le: ev.le, p_message: ev.message ?? null, p_evenement: null,
    });
    if (error) throw new Error(error.message);
    if (nouveau) n++;
  }
  return n;
}

/** Actualisation à la demande d'un utilisateur : accès vérifié par la session (RLS), écriture par le serveur. */
export async function synchroniserTransmission(
  supabase: SupabaseClient,
  fournisseur: FournisseurPA,
  entrepriseId: string,
  transmissionId: string,
): Promise<number> {
  if (!cleSecreteConfiguree()) throw new Error("Actualisation indisponible : SUPABASE_SECRET_KEY non configurée sur le serveur");
  const { data, error } = await supabase
    .from("pa_transmissions")
    .select("id, identifiant_pa, statut, fournisseur")
    .eq("id", transmissionId)
    .eq("entreprise_id", entrepriseId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const t = data as { id: string; identifiant_pa: string | null; statut: StatutPA; fournisseur: string } | null;
  if (!t) throw new Error("Transmission introuvable");
  if (!t.identifiant_pa) throw new Error("Facture pas encore déposée : utilisez « Réessayer la transmission »");
  if (t.fournisseur !== fournisseur.nom) throw new Error("Transmission faite par une autre plateforme que celle configurée");
  return appliquerEtat(supabaseAdmin(), fournisseur, { id: t.id, identifiant_pa: t.identifiant_pa });
}

export type BilanSynchronisation = { statuts_mis_a_jour: number; depots_repris: number; encaissements_declares: number; reponses_transmises: number; erreurs: string[] };

/**
 * Tâche quotidienne : reprise des dépôts en échec technique, synchronisation des statuts en attente,
 * déclaration des encaissements (factures soldées), transmission des réponses aux factures reçues.
 */
export async function synchroniserPA(admin: SupabaseClient, fournisseur: FournisseurPA, limite = 200): Promise<BilanSynchronisation> {
  const bilan: BilanSynchronisation = { statuts_mis_a_jour: 0, depots_repris: 0, encaissements_declares: 0, reponses_transmises: 0, erreurs: [] };

  // 1. Dépôts en échec technique (au plus TENTATIVES_MAX essais, 10 minutes après le précédent)
  const { data: aDeposer, error: e0 } = await admin
    .from("pa_transmissions")
    .select("id, facture_id")
    .eq("fournisseur", fournisseur.nom)
    .eq("statut", "a_deposer")
    .lt("tentatives", TENTATIVES_MAX)
    .lt("updated_at", new Date(Date.now() - 10 * 60_000).toISOString())
    .order("updated_at")
    .limit(Math.min(limite, 50));
  if (e0) bilan.erreurs.push(`reprise des dépôts : ${e0.message}`);
  for (const t of (aDeposer ?? []) as { id: string; facture_id: string }[]) {
    try {
      const { data, error } = await admin.from("factures").select(SELECTION_FACTURE).eq("id", t.facture_id).single();
      if (error) throw new Error(error.message);
      await deposer(admin, admin, fournisseur, t.id, data as LigneFacture);
      bilan.depots_repris++;
    } catch (e) {
      bilan.erreurs.push(`dépôt ${t.id} : ${messageDe(e)}`);
    }
  }

  // 2. Statuts en attente
  const { data: enCours, error: e1 } = await admin
    .from("pa_transmissions")
    .select("id, identifiant_pa, statut")
    .eq("fournisseur", fournisseur.nom)
    .not("statut", "in", "(a_deposer,refusee,rejetee,encaissee)")
    .not("identifiant_pa", "is", null)
    .order("updated_at")
    .limit(limite);
  if (e1) bilan.erreurs.push(`statuts : ${e1.message}`);
  for (const t of (enCours ?? []) as { id: string; identifiant_pa: string; statut: StatutPA }[]) {
    try {
      bilan.statuts_mis_a_jour += await appliquerEtat(admin, fournisseur, t);
    } catch (e) {
      bilan.erreurs.push(`statut ${t.identifiant_pa} : ${messageDe(e)}`);
    }
  }

  // 3. Encaissements des factures soldées (statut « encaissée », obligatoire pour les prestations de services)
  const { data: aEncaisser, error: e2 } = await admin
    .from("pa_transmissions")
    .select("id, identifiant_pa, statut, factures(type, total_ttc, paiements(montant, date_paiement))")
    .eq("fournisseur", fournisseur.nom)
    .not("statut", "in", "(a_deposer,refusee,rejetee,encaissee)")
    .not("identifiant_pa", "is", null)
    .is("encaissement_declare_le", null)
    .limit(limite);
  if (e2) bilan.erreurs.push(`encaissements : ${e2.message}`);
  type LigneEnc = { id: string; identifiant_pa: string; statut: StatutPA; factures: { type: string; total_ttc: number; paiements: { montant: number; date_paiement: string }[] } | null };
  for (const t of (aEncaisser ?? []) as unknown as LigneEnc[]) {
    const f = t.factures;
    if (!f || f.type !== "facture" || statutFinal(t.statut)) continue;
    const paye = f.paiements.reduce((s, p) => s + Number(p.montant), 0);
    if (paye < Number(f.total_ttc) - 0.005 || paye <= 0) continue;
    try {
      const date = f.paiements.map((p) => p.date_paiement).sort().at(-1) ?? new Date().toISOString().slice(0, 10);
      const ev = await fournisseur.declarerEncaissement(t.identifiant_pa, { date, montant: Math.round(paye * 100) / 100 });
      const { error } = await admin.rpc("_pa_maj_statut", {
        p_transmission: t.id, p_statut: ev.statut, p_le: ev.le, p_message: ev.message ?? "Encaissement déclaré", p_evenement: `encaissement-${t.id}`,
      });
      if (error) throw new Error(error.message);
      bilan.encaissements_declares++;
    } catch (e) {
      bilan.erreurs.push(`encaissement ${t.identifiant_pa} : ${messageDe(e)}`);
    }
  }

  // 4. Réponses (approuvée / refusée) aux factures reçues pas encore transmises
  const { data: reponses, error: e3 } = await admin
    .from("factures_recues")
    .select("id, identifiant_pa, statut, motif_refus")
    .eq("fournisseur_pa", fournisseur.nom)
    .neq("statut", "a_traiter")
    .is("reponse_pa_le", null)
    .limit(Math.min(limite, 100));
  if (e3) bilan.erreurs.push(`réponses : ${e3.message}`);
  for (const r of (reponses ?? []) as { id: string; identifiant_pa: string; statut: "acceptee" | "refusee"; motif_refus: string | null }[]) {
    const ok = await transmettreReponse(admin, fournisseur, r);
    if (ok) bilan.reponses_transmises++;
    else bilan.erreurs.push(`réponse ${r.identifiant_pa} non transmise`);
  }
  return bilan;
}

/** Transmet la décision sur une facture reçue ; l'issue (ou l'erreur) est notée en base. */
export async function transmettreReponse(
  admin: SupabaseClient,
  fournisseur: FournisseurPA,
  r: { id: string; identifiant_pa: string; statut: "acceptee" | "refusee"; motif_refus: string | null },
): Promise<boolean> {
  let erreur: string | null = null;
  try {
    await fournisseur.repondreFactureRecue(r.identifiant_pa, r.statut === "acceptee" ? "approuvee" : "refusee", r.motif_refus ?? undefined);
  } catch (e) {
    erreur = messageDe(e);
  }
  const { error } = await admin.rpc("_pa_noter_reponse_recue", { p_facture_recue: r.id, p_erreur: erreur });
  if (error) console.error("PA : réponse à une facture reçue", error.message);
  return erreur === null && !error;
}
