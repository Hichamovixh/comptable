import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleSecreteConfiguree, supabaseAdmin } from "./supabase/admin";
import { identiteDepuisLigne, logoCompatiblePdfA, versionLogo, type Habillage, type IdentiteDocuments } from "./identite";

/**
 * Réglages des documents d'une entreprise, lus avec le client fourni : session de l'utilisateur (RLS : membres
 * de l'entreprise) ou client serveur (tâche quotidienne). Valeurs par défaut si rien n'est réglé ou en cas d'erreur
 * (un document doit toujours pouvoir être produit).
 */
export async function lireIdentite(client: Pick<SupabaseClient, "from">, entrepriseId: string): Promise<IdentiteDocuments> {
  const { data, error } = await client.from("identite_documents").select("*").eq("entreprise_id", entrepriseId).maybeSingle();
  if (error) {
    console.error("Réglages des documents", error.message);
    return identiteDepuisLigne(null);
  }
  return identiteDepuisLigne(data as Record<string, unknown> | null);
}

/** Fichier du logo (PNG préparé à l'envoi), ou null s'il est absent, illisible ou non conforme au PDF/A. */
export async function lireLogo(client: Pick<SupabaseClient, "storage">, chemin: string | null): Promise<Buffer | null> {
  if (!chemin) return null;
  const { data, error } = await client.storage.from("logos").download(chemin);
  if (error || !data) {
    console.error("Logo illisible", error?.message ?? chemin);
    return null;
  }
  const octets = Buffer.from(await data.arrayBuffer());
  return logoCompatiblePdfA(octets) ? octets : null;
}

/** Habillage des pages de l'application (impression) : logo servi par /api/logo pour l'entreprise courante. */
export function habillageApplication(i: IdentiteDocuments): Habillage {
  return {
    couleur: i.couleur_accent,
    logoUrl: i.logo_chemin ? `/api/logo?v=${versionLogo(i.logo_maj)}` : null,
  };
}

/** Habillage du lien client : couleur et logo exposés par identite_document_public() pour ce jeton seulement. */
export async function habillagePublic(client: Pick<SupabaseClient, "rpc">, jeton: string): Promise<Habillage> {
  const { data, error } = await client.rpc("identite_document_public", { p_jeton: jeton });
  if (error || !data || typeof data !== "object") return { couleur: null, logoUrl: null };
  const d = data as { couleur_accent?: unknown; logo?: unknown; logo_version?: unknown };
  return {
    couleur: typeof d.couleur_accent === "string" ? identiteDepuisLigne({ couleur_accent: d.couleur_accent }).couleur_accent : null,
    // Fichier servi par le serveur avec la clé secrète : sans elle, pas de logo (plutôt qu'une image cassée)
    logoUrl: d.logo === true && cleSecreteConfiguree() ? `/p/${encodeURIComponent(jeton)}/logo?v=${encodeURIComponent(String(d.logo_version ?? "0"))}` : null,
  };
}

/**
 * Logo de l'entreprise qui partage le document de ce jeton (lien client, emails). Le chemin du fichier n'est lu
 * que par le serveur (clé secrète), APRÈS validation du jeton par _logo_document_public. null sans logo ou
 * sans SUPABASE_SECRET_KEY (installation de test).
 */
export async function logoPublic(jeton: string): Promise<Buffer | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(jeton) || !cleSecreteConfiguree()) return null;
  try {
    const admin = supabaseAdmin();
    const { data: chemin, error } = await admin.rpc("_logo_document_public", { p_jeton: jeton });
    if (error) throw new Error(error.message);
    return typeof chemin === "string" && chemin ? await lireLogo(admin, chemin) : null;
  } catch (e) {
    console.error("Logo du lien client", e instanceof Error ? e.message : e);
    return null;
  }
}

/**
 * Habillage d'un email lié à un document partagé : couleur d'accent et logo servi par le lien de ce document
 * (adresse absolue, validée par le jeton ; aucune adresse de stockage). Sans clé secrète, pas de logo.
 */
export async function habillageEmail(
  client: Pick<SupabaseClient, "from">,
  entrepriseId: string,
  jeton: string | null,
  origine: string,
): Promise<{ couleur: string | null; logoUrl: string | null }> {
  const i = await lireIdentite(client, entrepriseId);
  const base = origine.replace(/\/+$/, "");
  const logoUrl =
    i.logo_chemin && jeton && /^[A-Za-z0-9_-]{20,64}$/.test(jeton) && /^https?:\/\//.test(base) && cleSecreteConfiguree()
      ? `${base}/p/${jeton}/logo?v=${versionLogo(i.logo_maj)}`
      : null;
  return { couleur: i.couleur_accent, logoUrl };
}
