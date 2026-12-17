"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE_ENTREPRISE, session, texte } from "@/lib/auth";
import { rechercherSiren, sirenValide, tvaIntra, type InfosEntreprise } from "@/lib/siren";
import type { EtatAction } from "@/lib/types";

export async function chercherEntreprise(siren: string): Promise<InfosEntreprise | { erreur: string }> {
  await session();
  const s = siren.replace(/\s/g, "");
  if (!sirenValide(s)) return { erreur: "SIREN invalide (9 chiffres, clé de contrôle)" };
  const infos = await rechercherSiren(s);
  return infos ?? { erreur: "Annuaire indisponible : complétez à la main" };
}

export async function creerEntreprise(_: EtatAction, fd: FormData): Promise<EtatAction> {
  const { supabase } = await session();
  const siren = texte(fd, "siren").replace(/\s/g, "");
  const raison = texte(fd, "raison_sociale");
  if (!raison) return { erreur: "Raison sociale requise" };
  if (!sirenValide(siren)) return { erreur: "SIREN invalide" };

  const { data, error } = await supabase.rpc("creer_entreprise", {
    p_raison_sociale: raison,
    p_siren: siren,
    p_forme: texte(fd, "forme") || "SASU",
    p_adresse: texte(fd, "adresse"),
    p_code_postal: texte(fd, "code_postal"),
    p_ville: texte(fd, "ville"),
    p_code_ape: texte(fd, "code_ape"),
    p_tva_intra: texte(fd, "tva_intra") || tvaIntra(siren),
  });
  if (error) return { erreur: error.message };

  (await cookies()).set(COOKIE_ENTREPRISE, String(data), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  redirect("/parametres?nouveau=1");
}

export async function changerEntreprise(fd: FormData): Promise<void> {
  const id = texte(fd, "entreprise_id", 36);
  const { supabase, userId } = await session();
  const { data } = await supabase.from("membres").select("entreprise_id").eq("user_id", userId).eq("entreprise_id", id).maybeSingle();
  if (data) {
    (await cookies()).set(COOKIE_ENTREPRISE, id, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  redirect("/tableau-de-bord");
}

/**
 * Nouvel essai d'acceptation des invitations en attente (ex. entreprise passée de l'offre Solo à l'offre Pro
 * depuis la dernière connexion). Les invitations encore bloquées restent affichées avec leur motif.
 */
export async function reessayerInvitations(): Promise<EtatAction> {
  const { supabase } = await session();
  const { data, error } = await supabase.rpc("accepter_invitations");
  if (error) return { erreur: error.message };
  revalidatePath("/", "layout");
  const n = Number(data ?? 0);
  return n > 0
    ? { ok: `${n} invitation(s) acceptée(s) : l'entreprise apparaît dans le sélecteur d'entreprise.` }
    : { erreur: "Invitation toujours bloquée : l'entreprise doit d'abord passer à l'offre Pro (ou vous inviter comme expert-comptable)." };
}
