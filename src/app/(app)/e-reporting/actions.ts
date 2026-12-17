"use server";

import { executer } from "@/lib/action";
import { contexte, contexteEcriture, dateOuNull, texte } from "@/lib/auth";
import { lirePeriodeER } from "@/lib/ereporting/periodes";
import { FREQUENCES, type FluxEReporting } from "@/lib/ereporting/regles";
import {
  actualiserDeclaration,
  calculerPeriode,
  chargerSources,
  deposerDeclaration,
  enregistrerPreparation,
  frequences,
  type EntrepriseER,
  type ParametresER,
} from "@/lib/ereporting/service";
import { fournisseurPA } from "@/lib/pa";
import { cleSecreteConfiguree, supabaseAdmin } from "@/lib/supabase/admin";
import { estPaysUE } from "@/lib/tva-internationale";
import type { EtatAction } from "@/lib/types";

function fluxValide(v: string): FluxEReporting {
  if (v !== "transactions" && v !== "paiements") throw new Error("Flux d'e-reporting invalide");
  return v;
}

/** Contexte d'une action sur une période : session en écriture, plateforme configurée, période vérifiée. */
async function contextePeriode(fluxBrut: string, debut: string) {
  const ctx = await contexteEcriture();
  if (!cleSecreteConfiguree()) throw new Error("E-reporting indisponible : SUPABASE_SECRET_KEY non configurée sur le serveur");
  const fournisseur = fournisseurPA();
  const flux = fluxValide(fluxBrut);
  const { data: p, error } = await ctx.supabase
    .from("ereporting_parametres")
    .select("active, debut, frequence_transactions, frequence_paiements")
    .eq("entreprise_id", ctx.entreprise.id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const e = ctx.entreprise as unknown as EntrepriseER;
  const periode = lirePeriodeER(debut, frequences(e, p as ParametresER | null)[flux]);
  if (!periode) throw new Error("Période invalide pour la fréquence de l'entreprise");
  // Contrôle d'accès et de cohérence par la base (rôle en écriture, PA active, période terminée)
  const { error: eDemande } = await ctx.supabase.rpc("demander_ereporting", { p_entreprise: e.id, p_flux: flux, p_debut: periode.debut, p_fin: periode.fin });
  if (eDemande) throw new Error(eDemande.message);
  return { ...ctx, e, flux, periode, fournisseur, admin: supabaseAdmin() };
}

async function preparerEtDeposer(fluxBrut: string, debut: string, rectifier: boolean): Promise<EtatAction> {
  const c = await contextePeriode(fluxBrut, debut);
  // Lecture des données avec la session de l'utilisateur (RLS), écriture par le serveur
  const sources = await chargerSources(c.supabase, c.e.id, c.periode.debut, c.periode.fin);
  const donnees = calculerPeriode(c.e, c.flux, c.periode, sources);
  const id = await enregistrerPreparation(c.admin, c.fournisseur.nom, c.e, c.flux, c.periode, donnees, rectifier);
  if (!id) return { ok: "Aucune opération à déclarer sur cette période : rien n'est transmis" };
  const { data } = await c.admin.from("ereporting_declarations").select("statut").eq("id", id).maybeSingle();
  const statut = (data as { statut: string } | null)?.statut;
  if (statut !== "a_transmettre") return { ok: "Déclaration déjà transmise et données inchangées : rien à renvoyer" };
  return { ok: await deposerDeclaration(c.admin, c.fournisseur, c.e, id) };
}

/** Prépare (ou recalcule) la déclaration d'une période échue et la transmet. */
export async function transmettrePeriode(flux: string, debut: string): Promise<EtatAction> {
  return executer(() => preparerEtDeposer(flux, debut, false));
}

/** Renvoi après rejet, ou déclaration rectificative si les données ont changé depuis la transmission. */
export async function retransmettrePeriode(flux: string, debut: string): Promise<EtatAction> {
  return executer(() => preparerEtDeposer(flux, debut, true));
}

/** Relit auprès de la plateforme le statut de la dernière version déposée de la période. */
export async function actualiserPeriode(flux: string, debut: string): Promise<EtatAction> {
  return executer(async () => {
    const c = await contextePeriode(flux, debut);
    const { data, error } = await c.supabase
      .from("ereporting_declarations")
      .select("id, identifiant_pa, fournisseur")
      .eq("entreprise_id", c.e.id)
      .eq("flux", c.flux)
      .eq("debut", c.periode.debut)
      .not("identifiant_pa", "is", null)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    const d = data as { id: string; identifiant_pa: string; fournisseur: string } | null;
    if (!d) throw new Error("Aucune déclaration déposée pour cette période");
    if (d.fournisseur !== c.fournisseur.nom) throw new Error("Déclaration transmise par une autre plateforme que celle configurée");
    const n = await actualiserDeclaration(c.admin, c.fournisseur, d);
    return { ok: n ? `${n} nouveau(x) statut(s)` : "Statut inchangé" };
  });
}

/** Paramètres de l'e-reporting (administrateurs). */
export async function enregistrerParametresER(_: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise, estAdmin, peutEcrire } = await contexte();
    if (!estAdmin || !peutEcrire) throw new Error("Réservé aux administrateurs");
    const debut = dateOuNull(fd, "debut");
    if (!debut) throw new Error("Date de début invalide");
    const freq = (cle: string) => {
      const v = texte(fd, cle, 20);
      if (!v) return null;
      if (!(FREQUENCES as readonly string[]).includes(v)) throw new Error("Fréquence invalide");
      return v;
    };
    const active = fd.get("active") === "on";
    const { error } = await supabase.from("ereporting_parametres").upsert(
      { entreprise_id: entreprise.id, active, debut, frequence_transactions: freq("frequence_transactions"), frequence_paiements: freq("frequence_paiements") },
      { onConflict: "entreprise_id" },
    );
    if (error) throw new Error(error.message);
    return { ok: active ? "E-reporting automatique activé" : "Réglages enregistrés (transmission automatique désactivée)" };
  });
}

/** Qualifie une dépense d'achat auprès d'un fournisseur étranger (données de transaction). */
export async function qualifierAchat(_: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const depense = texte(fd, "depense_id", 40);
    if (!/^[0-9a-f-]{36}$/.test(depense)) throw new Error("Choisissez une dépense");
    const pays = texte(fd, "pays", 2).toUpperCase();
    if (!/^[A-Z]{2}$/.test(pays) || pays === "FR") throw new Error("Pays du fournisseur : code ISO à deux lettres, hors France (ex. DE, US)");
    const tva = texte(fd, "fournisseur_tva", 20).replace(/[\s.-]/g, "").toUpperCase();
    if (!/^[A-Z0-9]*$/.test(tva)) throw new Error("Numéro de TVA du fournisseur invalide");
    const { error } = await supabase
      .from("ereporting_achats_etrangers")
      .upsert({ depense_id: depense, entreprise_id: entreprise.id, origine: estPaysUE(pays) ? "ue" : "hors_ue", pays, fournisseur_tva: tva }, { onConflict: "depense_id" });
    if (error) throw new Error(error.message);
    return { ok: "Achat à l'étranger enregistré : il figurera dans les données de transaction de sa période" };
  });
}

export async function retirerAchat(depenseId: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { error } = await supabase.from("ereporting_achats_etrangers").delete().eq("depense_id", depenseId).eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.message);
    return { ok: "Qualification retirée" };
  });
}
