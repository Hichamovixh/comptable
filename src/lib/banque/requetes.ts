import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { totalAvoirs, type AvoirLie } from "../factures";
import { arrondi2 } from "../format";
import type { CompteBancaire } from "../types";
import type { DepenseOuverte, FactureOuverte } from "./suggestions";

export async function listerFacturesOuvertes(supabase: SupabaseClient, entrepriseId: string): Promise<FactureOuverte[]> {
  const { data, error } = await supabase
    .from("factures")
    .select("id, numero, total_ttc, date_emission, date_echeance, client_snapshot, paiements(montant), avoirs:factures!facture_origine_id(total_ttc, statut), factures_compte_bancaire(compte_bancaire_id)")
    .eq("entreprise_id", entrepriseId)
    .eq("statut", "emise")
    .eq("type", "facture")
    .order("date_emission");
  if (error) throw new Error(error.message);
  type Choix = { compte_bancaire_id: string } | { compte_bancaire_id: string }[] | null;
  type L = { id: string; numero: string; total_ttc: number; date_emission: string; date_echeance: string | null; client_snapshot: { nom?: string } | null; paiements: { montant: number }[]; avoirs: AvoirLie[] | null; factures_compte_bancaire: Choix };
  const compteDe = (c: Choix) => (Array.isArray(c) ? c[0]?.compte_bancaire_id : c?.compte_bancaire_id) ?? null;
  return ((data ?? []) as L[])
    .map((f) => ({
      id: f.id,
      numero: f.numero,
      client: f.client_snapshot?.nom ?? "",
      date_emission: f.date_emission,
      echeance: f.date_echeance,
      reste: arrondi2(Number(f.total_ttc) - f.paiements.reduce((s, p) => s + Number(p.montant), 0) - totalAvoirs(f.avoirs)),
      compte_bancaire_id: compteDe(f.factures_compte_bancaire),
    }))
    .filter((f) => f.reste > 0);
}

export async function listerDepensesOuvertes(supabase: SupabaseClient, entrepriseId: string): Promise<DepenseOuverte[]> {
  const { data, error } = await supabase
    .from("depenses")
    .select("id, fournisseur, libelle, montant_ttc, date_depense, compte")
    .eq("entreprise_id", entrepriseId)
    .is("date_paiement", null)
    .order("date_depense");
  if (error) throw new Error(error.message);
  type L = { id: string; fournisseur: string; libelle: string; montant_ttc: number; date_depense: string; compte: string };
  return ((data ?? []) as L[]).map((d) => ({ ...d, ttc: Number(d.montant_ttc) }));
}

/** Comptes bancaires de l'entreprise (archivés compris), le compte par défaut en tête. */
export async function listerComptesBancaires(supabase: SupabaseClient, entrepriseId: string): Promise<CompteBancaire[]> {
  const { data, error } = await supabase
    .from("comptes_bancaires")
    .select("id, libelle, banque, iban, bic, compte_num, par_defaut, archive")
    .eq("entreprise_id", entrepriseId)
    .order("compte_num");
  if (error) throw new Error(error.message);
  return ((data ?? []) as CompteBancaire[]).sort((a, b) => Number(b.par_defaut) - Number(a.par_defaut) || a.compte_num.localeCompare(b.compte_num));
}
