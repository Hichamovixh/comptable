import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { lireIdentite, lireLogo } from "@/lib/identite-serveur";
import { mentionsFacture, partiesFacture } from "@/lib/mentions";
import { cleSecreteConfiguree, supabaseAdmin } from "@/lib/supabase/admin";
import type { Client, Entreprise, Facture } from "@/lib/types";
import { cheminArchive } from "./chemin";
import { genererCII } from "./cii";
import { genererPdfFacturX } from "./pdf";

export type FactureArchivable = Facture & {
  entreprise_id: string;
  facturx_path?: string | null;
  origine: { numero: string; date_emission: string } | null;
};

/** XML CII (EN 16931) de la facture, avec les données figées à l'émission. */
export function xmlFacture(f: FactureArchivable, entreprise: Entreprise, clientCourant: Client): string {
  const { emetteur, client } = partiesFacture(f, entreprise, clientCourant);
  return genererCII({ facture: f, emetteur, client, origine: f.origine });
}

/** Client qui a lu la facture : session de l'utilisateur (RLS) ou client serveur. */
type Lecteur = Pick<SupabaseClient, "storage" | "from">;

async function genererPdf(lecteur: Lecteur, f: FactureArchivable, entreprise: Entreprise, clientCourant: Client): Promise<Buffer> {
  const { emetteur, client } = partiesFacture(f, entreprise, clientCourant);
  const xml = genererCII({ facture: f, emetteur, client, origine: f.origine });
  const { infos, mentions } = mentionsFacture(f, emetteur, client, f.origine);
  // Habillage (logo, couleur) de l'entreprise au moment de la génération : l'exemplaire archivé le conserve
  const identite = await lireIdentite(lecteur, f.entreprise_id);
  const logo = await lireLogo(lecteur, identite.logo_chemin);
  return genererPdfFacturX({ facture: f, emetteur, client, infos, mentions, xml, logo, couleur: identite.couleur_accent });
}

async function telecharger(lecteur: Pick<SupabaseClient, "storage">, chemin: string): Promise<Buffer | null> {
  const { data, error } = await lecteur.storage.from("factures").download(chemin);
  return error || !data ? null : Buffer.from(await data.arrayBuffer());
}

/**
 * Exemplaire Factur-X d'une facture émise.
 *
 * `lecteur` est le client qui a lu la facture : la session de l'utilisateur (RLS, contrôle d'accès
 * déjà fait par cette lecture) ou le client serveur (tâche quotidienne).
 * 1. Exemplaire archivé : servi tel quel.
 * 2. Sinon, PDF généré puis archivé par le serveur (clé secrète) : dépôt dans le bucket et
 *    enregistrement unique du chemin (_enregistrer_archive_facturx). Les utilisateurs n'ont plus
 *    aucun droit d'écriture sur ce bucket ni sur facturx_path.
 * 3. Sans SUPABASE_SECRET_KEY (installation de test) : PDF généré à la volée, sans archive.
 */
export async function exemplaireFacturX(
  lecteur: Lecteur,
  f: FactureArchivable,
  entreprise: Entreprise,
  client: Client,
): Promise<Buffer> {
  if (f.statut !== "emise" || !f.numero) throw new Error("Factur-X disponible uniquement pour une facture émise");

  if (f.facturx_path) {
    const archive = await telecharger(lecteur, f.facturx_path);
    if (archive) return archive;
    // Fichier archivé illisible : on régénère le même contenu (données figées), sans le réenregistrer.
    console.error(`Archive Factur-X illisible : ${f.facturx_path}`);
    return genererPdf(lecteur, f, entreprise, client);
  }

  const pdf = await genererPdf(lecteur, f, entreprise, client);
  if (!cleSecreteConfiguree()) return pdf;

  try {
    const admin = supabaseAdmin();
    let chemin = cheminArchive(f.entreprise_id, f.date_emission, f.numero);
    let depot = await admin.storage.from("factures").upload(chemin, pdf, { contentType: "application/pdf", upsert: false });
    if (depot.error) {
      // Chemin nominal occupé (requête concurrente, ou dépôt antérieur non enregistré) : jamais écrasé
      chemin = cheminArchive(f.entreprise_id, f.date_emission, f.numero, crypto.randomUUID());
      depot = await admin.storage.from("factures").upload(chemin, pdf, { contentType: "application/pdf", upsert: false });
      if (depot.error) throw new Error(depot.error.message);
    }
    const { data: retenu, error } = await admin.rpc("_enregistrer_archive_facturx", { p_facture: f.id, p_chemin: chemin });
    if (error) throw new Error(error.message);
    if (retenu !== chemin) {
      // Une requête concurrente a archivé avant nous : on sert son exemplaire et on retire notre dépôt
      await admin.storage.from("factures").remove([chemin]);
      const archive = await telecharger(admin, String(retenu));
      if (archive) return archive;
    }
  } catch (e) {
    // L'archivage sera retenté au prochain téléchargement ; le document reste servi
    console.error("Archivage Factur-X", e instanceof Error ? e.message : e);
  }
  return pdf;
}
