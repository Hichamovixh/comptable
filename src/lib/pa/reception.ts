import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { TAILLE_MAX_FICHIER_RECU } from "./evenement-generique";
import { extraireXmlFacturX } from "./extraction-pdf";
import { donneesFactureRecue, ErreurLectureCII } from "./lecture-cii";
import { lireFactureXml } from "./lecture-facture";
import { ErreurPA, type FichierRecu, type FournisseurPA } from "./types";

export type EntreeReception = { identifiant: string; destinataire: string; fichier: FichierRecu | null };

/** Facture reçue non enregistrable (destinataire inconnu, fichier illisible) : réessayer ne servirait à rien. */
export class ErreurReception extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ErreurReception";
  }
}

/**
 * Enregistre une facture reçue (webhook ou démonstration) : entreprise destinataire retrouvée par son
 * adresse électronique, fichier téléchargé si besoin, XML lu (CII extrait du PDF Factur-X, ou XML seul CII ou UBL 2.1),
 * fichier déposé dans le bucket privé « factures_recues », ligne créée par _pa_enregistrer_facture_recue.
 * Idempotente : une facture déjà enregistrée n'est ni redéposée ni dupliquée.
 */
export async function enregistrerFactureRecue(
  admin: SupabaseClient,
  fournisseur: FournisseurPA,
  entree: EntreeReception,
  entrepriseConnue?: string,
): Promise<{ id: string; nouvelle: boolean }> {
  let entrepriseId = entrepriseConnue ?? null;
  if (!entrepriseId) {
    const { data, error } = await admin.rpc("_pa_entreprise_destinataire", { p_adresse: entree.destinataire });
    if (error) throw new Error(error.message);
    entrepriseId = (data as string | null) ?? null;
  }
  if (!entrepriseId) throw new ErreurReception(`Destinataire inconnu ou ambigu : ${entree.destinataire.slice(0, 40)}`);

  const { data: existante, error: eLecture } = await admin
    .from("factures_recues")
    .select("id")
    .eq("entreprise_id", entrepriseId)
    .eq("fournisseur_pa", fournisseur.nom)
    .eq("identifiant_pa", entree.identifiant)
    .maybeSingle();
  if (eLecture) throw new Error(eLecture.message);
  if (existante) return { id: (existante as { id: string }).id, nouvelle: false };

  const fichier = entree.fichier ?? (await fournisseur.telechargerFactureRecue(entree.identifiant));
  if (fichier.contenu.length === 0 || fichier.contenu.length > TAILLE_MAX_FICHIER_RECU) {
    throw new ErreurReception("Fichier de facture vide ou trop volumineux (10 Mo maximum)");
  }
  let donnees: Record<string, unknown>;
  try {
    const xml = fichier.type === "application/pdf" ? extraireXmlFacturX(fichier.contenu) : fichier.contenu.toString("utf8");
    const facture = lireFactureXml(xml);
    donnees = donneesFactureRecue(facture);
  } catch (e) {
    if (e instanceof ErreurLectureCII) throw new ErreurReception(`Facture illisible : ${e.message}`);
    throw e;
  }

  const annee = new Date().getFullYear();
  const extension = fichier.type === "application/pdf" ? "pdf" : "xml";
  const chemin = `${entrepriseId}/${annee}/${crypto.randomUUID()}.${extension}`;
  const depot = await admin.storage.from("factures_recues").upload(chemin, fichier.contenu, { contentType: fichier.type, upsert: false });
  if (depot.error) throw new Error(`Dépôt du fichier reçu : ${depot.error.message}`);

  const { data: id, error } = await admin.rpc("_pa_enregistrer_facture_recue", {
    p_entreprise: entrepriseId,
    p_fournisseur_pa: fournisseur.nom,
    p_identifiant: entree.identifiant,
    p_donnees: donnees,
    p_fichier_path: chemin,
    p_fichier_type: fichier.type,
  });
  if (error) {
    await admin.storage.from("factures_recues").remove([chemin]);
    throw new Error(error.message);
  }
  // Enregistrement concurrent plus rapide : on retire notre exemplaire du fichier
  const { data: retenue } = await admin.from("factures_recues").select("fichier_path").eq("id", String(id)).maybeSingle();
  const nouvelle = (retenue as { fichier_path: string | null } | null)?.fichier_path === chemin;
  if (!nouvelle) await admin.storage.from("factures_recues").remove([chemin]);
  return { id: String(id), nouvelle };
}

export function estErreurDefinitive(e: unknown): boolean {
  return e instanceof ErreurReception || (e instanceof ErreurPA && e.definitive);
}
