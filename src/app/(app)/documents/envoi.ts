"use server";

import { executer } from "@/lib/action";
import { contexte, contexteEcriture, texte } from "@/lib/auth";
import { emailConfigure, envoyerEmail, type PieceJointe } from "@/lib/email";
import { corpsEnvoi, sujetEnvoi } from "@/lib/envoi";
import { genererCII } from "@/lib/facturx/cii";
import { genererPdfFacturX } from "@/lib/facturx/pdf";
import { ajouterJours } from "@/lib/format";
import { mentionsFacture, partiesFacture } from "@/lib/mentions";
import { origine } from "@/lib/origine";
import type { Client, EtatAction, Facture } from "@/lib/types";

export type PreparationEnvoi = {
  jeton: string;
  lien: string;
  destinataire: string;
  sujet: string;
  corps: string;
  direct: boolean;
};

/** Crée le lien sécurisé et prépare le message (destinataire = email du client). */
export async function preparerEnvoi(type: "devis" | "facture", id: string): Promise<PreparationEnvoi | { erreur: string }> {
  try {
    const { supabase, entreprise } = await contexteEcriture();
    const { data: jeton, error } = await supabase.rpc("creer_partage", { p_type: type, p_document: id });
    if (error) throw new Error(error.message);
    const lien = `${await origine()}/p/${jeton}`;

    const table = type === "devis" ? "devis" : "factures";
    const { data } = await supabase.from(table).select("*, clients(nom, email)").eq("id", id).eq("entreprise_id", entreprise.id).maybeSingle();
    if (!data) throw new Error("Document introuvable dans l'entreprise courante");
    const d = data as Record<string, unknown> & { clients: { nom: string; email: string } };
    const infos = {
      type,
      numero: String(d.numero),
      avoir: d.type === "avoir",
      montantTtc: Number(d.total_ttc),
      echeance: (d.date_echeance as string | null) ?? null,
      validiteJusquau: type === "devis" ? ajouterJours(String(d.date_devis), Number(d.validite_jours)) : null,
      client: d.clients.nom,
      entreprise: entreprise.raison_sociale,
      lien,
    } as const;
    return {
      jeton: String(jeton),
      lien,
      destinataire: d.clients.email ?? "",
      sujet: sujetEnvoi(infos),
      corps: corpsEnvoi(infos),
      direct: emailConfigure(),
    };
  } catch (e) {
    return { erreur: e instanceof Error ? e.message : "Préparation impossible" };
  }
}

/** Envoi depuis la messagerie de l'utilisateur (mailto) : on trace seulement. */
export async function noterEnvoi(jeton: string, destinataire: string): Promise<void> {
  const { supabase } = await contexteEcriture();
  await supabase.rpc("noter_envoi", { p_jeton: jeton, p_destinataire: destinataire.slice(0, 200) });
}

/** Envoi direct par le service d'email, avec la facture Factur-X en pièce jointe. */
export async function envoyerDirect(type: "devis" | "facture", id: string, jeton: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise, email } = await contexteEcriture();
    const a = texte(fd, "a", 200);
    const sujet = texte(fd, "sujet", 200);
    const corps = texte(fd, "corps", 5000);
    if (!a || !sujet || !corps) throw new Error("Destinataire, objet et message requis");
    // Le jeton et l'identifiant viennent du navigateur : on n'envoie (depuis le domaine de l'application)
    // que pour un document de l'entreprise courante, partagé par ce jeton.
    const { data: partage } = await supabase
      .from("partages")
      .select("id")
      .eq("jeton", jeton)
      .eq("type", type)
      .eq("document_id", id)
      .eq("entreprise_id", entreprise.id)
      .maybeSingle();
    if (!partage) throw new Error("Document introuvable : rouvrez la fenêtre d'envoi");

    const pieces: PieceJointe[] = [];
    if (type === "facture") {
      const { data } = await supabase
        .from("factures")
        .select("*, clients(*), origine:facture_origine_id(numero, date_emission)")
        .eq("id", id)
        .eq("entreprise_id", entreprise.id)
        .maybeSingle();
      if (!data) throw new Error("Facture introuvable");
      const f = data as Facture & { clients: Client; origine: { numero: string; date_emission: string } | null };
      const { emetteur, client } = partiesFacture(f, entreprise, f.clients);
      const xml = genererCII({ facture: f, emetteur, client, origine: f.origine });
      const { infos, mentions } = mentionsFacture(f, emetteur, client, f.origine);
      const pdf = await genererPdfFacturX({ facture: f, emetteur, client, infos, mentions, xml });
      pieces.push({ nom: `${String(f.numero).replace(/[^A-Za-z0-9_-]/g, "_")}.pdf`, contenu: pdf, type: "application/pdf" });
    }

    await envoyerEmail({
      a,
      sujet,
      texte: corps,
      repondreA: entreprise.email || email,
      nomExpediteur: entreprise.raison_sociale,
      pieces,
    });
    await supabase.rpc("noter_envoi", { p_jeton: jeton, p_destinataire: a });
    return { ok: `Envoyé à ${a}` };
  });
}

/** Statistiques de partage pour l'affichage (envoyé, consulté). */
export async function etatPartage(type: "devis" | "facture", id: string) {
  const { supabase } = await contexte();
  const { data } = await supabase.from("partages").select("envoye_le, envoye_a, vu_le, vues").eq("type", type).eq("document_id", id).maybeSingle();
  return data as { envoye_le: string | null; envoye_a: string | null; vu_le: string | null; vues: number } | null;
}
