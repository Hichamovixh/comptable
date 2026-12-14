"use server";

import { messageMotDePasse } from "@/lib/erreurs-auth";
import { createClient } from "@/lib/supabase/server";
import type { EtatAction } from "@/lib/types";

export async function changerMotDePasse(_: EtatAction, fd: FormData): Promise<EtatAction> {
  const password = String(fd.get("password") ?? "");
  if (password.length < 10) return { erreur: "10 caractères minimum" };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { erreur: messageMotDePasse(error) };
  return { ok: "Mot de passe mis à jour" };
}
