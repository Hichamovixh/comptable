"use server";

import { executer } from "@/lib/action";
import { contexte } from "@/lib/auth";
import type { EtatAction } from "@/lib/types";

/** Masque l'assistant de démarrage pour l'utilisateur courant (préférence personnelle, par entreprise). */
export async function masquerAssistant(): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexte();
    const { error } = await supabase.from("demarrage_masque").upsert({ entreprise_id: entreprise.id }, { onConflict: "entreprise_id,user_id", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
    return { ok: "Assistant masqué" };
  });
}

export async function afficherAssistant(): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise, userId } = await contexte();
    const { error } = await supabase.from("demarrage_masque").delete().eq("entreprise_id", entreprise.id).eq("user_id", userId);
    if (error) throw new Error(error.message);
    return { ok: "Assistant affiché" };
  });
}
