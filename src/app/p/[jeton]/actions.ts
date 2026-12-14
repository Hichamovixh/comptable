"use server";

import { revalidatePath } from "next/cache";
import { ipVisiteur } from "@/lib/origine";
import { createClient } from "@/lib/supabase/server";
import type { EtatAction } from "@/lib/types";

export async function repondreDevis(jeton: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  const accepte = fd.get("decision") !== "refuser";
  if (accepte && fd.get("bon_pour_accord") !== "on") return { erreur: "Cochez « Bon pour accord » pour accepter le devis" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("repondre_devis_public", {
    p_jeton: jeton,
    p_accepte: accepte,
    p_nom: String(fd.get("nom") ?? "").slice(0, 120),
    p_commentaire: String(fd.get("commentaire") ?? "").slice(0, 1000),
    p_ip: await ipVisiteur(),
  });
  if (error) return { erreur: error.message };
  // Erreurs de saisie renvoyées (et non levées) pour que la tentative soit comptée (10 par heure et par lien)
  if (data !== "accepte" && data !== "refuse") return { erreur: String(data ?? "Réponse impossible") };
  revalidatePath(`/p/${jeton}`);
  return { ok: accepte ? "Merci ! Votre accord a bien été enregistré." : "Votre réponse a bien été transmise." };
}
