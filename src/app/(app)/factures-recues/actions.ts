"use server";

import { executer } from "@/lib/action";
import { contexteEcriture, dateOuNull, texte } from "@/lib/auth";
import { aujourdhui } from "@/lib/format";
import { cheminJustificatif } from "@/lib/justificatifs";
import { configurationPA, fournisseurPA } from "@/lib/pa";
import { fichierDemonstration } from "@/lib/pa/demonstration";
import { enregistrerFactureRecue } from "@/lib/pa/reception";
import { SimulateurPA } from "@/lib/pa/simulateur";
import { transmettreReponse } from "@/lib/pa/transmission";
import { cleSecreteConfiguree, supabaseAdmin } from "@/lib/supabase/admin";
import type { EtatAction } from "@/lib/types";

type FactureRecueLue = { id: string; identifiant_pa: string; fournisseur_pa: string; statut: string; motif_refus: string | null; fichier_path: string | null; fichier_type: string | null };

/** Décision transmise au fournisseur par la plateforme (au mieux ; la tâche quotidienne reprend les échecs). */
async function notifierPlateforme(id: string): Promise<string> {
  const config = configurationPA();
  if (!config.configure || !cleSecreteConfiguree()) return "";
  const admin = supabaseAdmin();
  const { data } = await admin.from("factures_recues").select("id, identifiant_pa, fournisseur_pa, statut, motif_refus").eq("id", id).maybeSingle();
  const r = data as FactureRecueLue | null;
  if (!r || r.fournisseur_pa !== config.fournisseur.nom || (r.statut !== "acceptee" && r.statut !== "refusee")) return "";
  const ok = await transmettreReponse(admin, config.fournisseur, { id: r.id, identifiant_pa: r.identifiant_pa, statut: r.statut, motif_refus: r.motif_refus });
  return ok ? " Le fournisseur en est informé par la plateforme." : " La réponse au fournisseur sera retransmise automatiquement.";
}

/** Taux de change saisi (1 unité de la devise = x €), facultatif ; null si absent. */
function tauxSaisi(fd: FormData): number | null {
  const brut = texte(fd, "taux_change", 30).replace(",", ".").replace(/\s/g, "");
  if (!brut) return null;
  const t = Number(brut);
  if (!Number.isFinite(t) || t <= 0 || t >= 100_000) throw new Error("Taux de change invalide : nombre positif, ex. 0,92 pour 1 USD = 0,92 €");
  return t;
}

/** Accepter : copie du PDF en justificatif, puis dépense pré-remplie (en euros) créée en base dans la même transaction. */
export async function accepterFactureRecue(id: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  let complement = "";
  const res = await executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const compte = texte(fd, "compte", 10);
    if (!/^\d{6}$/.test(compte)) throw new Error("Choisissez une catégorie de dépense");
    const datePaiement = fd.get("payee") === "on" ? dateOuNull(fd, "date_paiement") ?? aujourdhui() : null;
    const taux = tauxSaisi(fd);

    const { data, error } = await supabase
      .from("factures_recues")
      .select("id, identifiant_pa, fournisseur_pa, statut, motif_refus, fichier_path, fichier_type")
      .eq("id", id)
      .eq("entreprise_id", entreprise.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    const r = data as FactureRecueLue | null;
    if (!r) throw new Error("Facture reçue introuvable");
    if (r.statut !== "a_traiter") throw new Error("Facture déjà traitée");

    // Le PDF devient le justificatif de la dépense (le XML seul reste consultable dans Factures reçues)
    let justificatif: string | null = null;
    if (r.fichier_path && r.fichier_type === "application/pdf") {
      const { data: fichier, error: eDl } = await supabase.storage.from("factures_recues").download(r.fichier_path);
      if (eDl || !fichier) throw new Error(`Lecture du fichier reçu : ${eDl?.message ?? "introuvable"}`);
      justificatif = cheminJustificatif(entreprise.id, "pdf", new Date().getFullYear());
      const { error: eUp } = await supabase.storage.from("justificatifs").upload(justificatif, fichier, { contentType: "application/pdf", upsert: false });
      if (eUp) throw new Error(`Copie du justificatif : ${eUp.message}`);
    }
    const { error: eRpc } = await supabase.rpc("accepter_facture_recue", {
      p_facture_recue: id, p_compte: compte, p_date_paiement: datePaiement, p_justificatif: justificatif, p_taux_change: taux,
    });
    if (eRpc) {
      if (justificatif) await supabase.storage.from("justificatifs").remove([justificatif]);
      throw new Error(eRpc.message);
    }
    complement = await notifierPlateforme(id);
  });
  if (res.erreur) return res;
  return { ok: `Facture acceptée : dépense créée.${complement}` };
}

/**
 * Accepter un avoir fournisseur : écritures d'opérations diverses qui diminuent la charge et la TVA
 * déductible (la table des dépenses n'admet pas de montant négatif, voir 0024).
 */
export async function accepterAvoirRecu(id: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  let complement = "";
  const res = await executer(async () => {
    const { supabase } = await contexteEcriture();
    const compte = texte(fd, "compte", 10);
    if (!/^\d{6}$/.test(compte)) throw new Error("Choisissez la catégorie de charge à diminuer");
    const { error } = await supabase.rpc("accepter_avoir_recu", { p_facture_recue: id, p_compte: compte, p_taux_change: tauxSaisi(fd) });
    if (error) throw new Error(error.message);
    complement = await notifierPlateforme(id);
  });
  if (res.erreur) return res;
  return { ok: `Avoir accepté : charge et TVA déductible diminuées (écritures dans le journal).${complement}` };
}

export async function refuserFactureRecue(id: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase } = await contexteEcriture();
    const motif = texte(fd, "motif", 500);
    if (motif.length < 3) throw new Error("Indiquez le motif du refus");
    const { error } = await supabase.rpc("refuser_facture_recue", { p_facture_recue: id, p_motif: motif });
    if (error) throw new Error(error.message);
    return { ok: `Facture refusée.${await notifierPlateforme(id)}` };
  });
}

/** Simulateur uniquement : injecte des factures fournisseurs de démonstration (même chemin que le webhook). */
export async function recevoirDemonstration(): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const fournisseur = fournisseurPA();
    if (!(fournisseur instanceof SimulateurPA)) throw new Error("Factures de démonstration disponibles uniquement avec le simulateur");
    if (!cleSecreteConfiguree()) throw new Error("SUPABASE_SECRET_KEY requise pour enregistrer des factures reçues");
    const { data: p } = await supabase.from("pa_parametres").select("active").eq("entreprise_id", entreprise.id).maybeSingle();
    if (!(p as { active: boolean } | null)?.active) throw new Error("Activez d'abord la facture électronique dans Paramètres");
    const admin = supabaseAdmin();
    let nouvelles = 0;
    for (const ev of fournisseur.evenementsDemonstration(entreprise.siren, aujourdhui())) {
      if (ev.type !== "facture_recue") continue;
      const fichier = await fichierDemonstration(ev.identifiant, { nom: entreprise.raison_sociale });
      const r = await enregistrerFactureRecue(admin, fournisseur, { identifiant: ev.identifiant, destinataire: ev.destinataire, fichier }, entreprise.id);
      if (r.nouvelle) nouvelles++;
    }
    return { ok: nouvelles ? `${nouvelles} facture(s) de démonstration reçue(s)` : "Factures de démonstration du jour déjà reçues" };
  });
}

