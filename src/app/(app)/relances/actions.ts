"use server";

import { executer } from "@/lib/action";
import { contexteEcriture, texte } from "@/lib/auth";
import { emailConfigure, envoyerEmail } from "@/lib/email";
import { totalAvoirs, type AvoirLie } from "@/lib/factures";
import { habillageEmail } from "@/lib/identite-serveur";
import { origine } from "@/lib/origine";
import { sujetRelance, texteRelance, type NiveauRelance } from "@/lib/relances";
import { consommerUsage } from "@/lib/usage";
import type { EtatAction } from "@/lib/types";

export type PreparationRelance = { sujet: string; corps: string; destinataire: string; direct: boolean };

function niveauValide(n: number): NiveauRelance {
  if (n !== 1 && n !== 2 && n !== 3) throw new Error("Niveau de relance invalide");
  return n;
}

export async function preparerRelance(factureId: string, niveau: number): Promise<PreparationRelance | { erreur: string }> {
  try {
    const n = niveauValide(niveau);
    const { supabase, entreprise } = await contexteEcriture();
    const { data, error } = await supabase
      .from("factures")
      .select("numero, date_emission, date_echeance, total_ttc, client_snapshot, societe_snapshot, clients(email, est_professionnel), paiements(montant), avoirs:factures!facture_origine_id(total_ttc, statut)")
      .eq("id", factureId)
      .eq("entreprise_id", entreprise.id)
      .eq("statut", "emise")
      .single();
    if (error || !data) throw new Error("Facture introuvable");
    const f = data as unknown as {
      numero: string; date_emission: string; date_echeance: string; total_ttc: number;
      client_snapshot: { email?: string; est_professionnel?: boolean } | null;
      societe_snapshot: { iban?: string } | null;
      clients: { email: string; est_professionnel: boolean } | null; paiements: { montant: number }[]; avoirs: AvoirLie[] | null;
    };
    const { data: jeton } = await supabase.rpc("creer_partage", { p_type: "facture", p_document: factureId });
    const infos = {
      numero: f.numero,
      dateEmission: f.date_emission,
      echeance: f.date_echeance,
      reste: Number(f.total_ttc) - f.paiements.reduce((t, p) => t + Number(p.montant), 0) - totalAvoirs(f.avoirs),
      entreprise: entreprise.raison_sociale,
      lien: jeton ? `${await origine()}/p/${jeton}` : undefined,
      // IBAN imprimé sur la facture (compte de règlement figé à l'émission)
      iban: f.societe_snapshot?.iban || entreprise.iban || undefined,
      tauxPenalites: entreprise.taux_penalites,
      professionnel: f.clients?.est_professionnel ?? f.client_snapshot?.est_professionnel ?? true,
    };
    return {
      sujet: sujetRelance(n, infos),
      corps: texteRelance(n, infos),
      destinataire: f.clients?.email || f.client_snapshot?.email || "",
      direct: emailConfigure(),
    };
  } catch (e) {
    return { erreur: e instanceof Error ? e.message : "Préparation impossible" };
  }
}

export async function noterRelance(factureId: string, niveau: number, canal: "messagerie" | "manuel", destinataire: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase } = await contexteEcriture();
    const { error } = await supabase.rpc("enregistrer_relance", {
      p_facture: factureId,
      p_niveau: niveauValide(niveau),
      p_canal: canal,
      p_destinataire: destinataire.slice(0, 200),
    });
    if (error) throw new Error(error.message);
    return { ok: canal === "manuel" ? "Relance par téléphone / courrier enregistrée" : "Relance par messagerie enregistrée" };
  });
}

export async function envoyerRelance(factureId: string, niveau: number, _: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise, email } = await contexteEcriture();
    const a = texte(fd, "a", 200);
    const n = niveauValide(niveau);
    // Vérifie la facture avant d'envoyer : pas d'email au nom de l'entreprise pour une facture qui n'est pas la sienne
    const { data: f } = await supabase
      .from("factures")
      .select("id")
      .eq("id", factureId)
      .eq("entreprise_id", entreprise.id)
      .eq("statut", "emise")
      .maybeSingle();
    if (!f) throw new Error("Facture introuvable");
    await consommerUsage(supabase, entreprise.id, "email");
    // Logo servi par le lien client de la facture s'il existe déjà (aucun lien créé pour l'occasion)
    const { data: partage } = await supabase
      .from("partages")
      .select("jeton")
      .eq("type", "facture")
      .eq("document_id", factureId)
      .eq("entreprise_id", entreprise.id)
      .maybeSingle();
    await envoyerEmail({
      a,
      sujet: texte(fd, "sujet", 200),
      texte: texte(fd, "corps", 6000),
      repondreA: entreprise.email || email,
      nomExpediteur: entreprise.raison_sociale,
      habillage: await habillageEmail(supabase, entreprise.id, (partage as { jeton: string } | null)?.jeton ?? null, await origine()),
    });
    const { error } = await supabase.rpc("enregistrer_relance", { p_facture: factureId, p_niveau: n, p_canal: "email", p_destinataire: a });
    if (error) throw new Error(error.message);
    return { ok: `Relance envoyée à ${a}` };
  });
}

export async function basculerRelancesAuto(actif: boolean): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise, estAdmin } = await contexteEcriture();
    if (!estAdmin) throw new Error("Réservé aux administrateurs");
    const { error } = await supabase.from("entreprises").update({ relances_auto: actif }).eq("id", entreprise.id);
    if (error) throw new Error(error.message);
    return { ok: actif ? "Relances automatiques activées" : "Relances automatiques désactivées" };
  });
}
