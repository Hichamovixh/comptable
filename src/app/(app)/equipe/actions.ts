"use server";

import { executer } from "@/lib/action";
import { contexte, texte } from "@/lib/auth";
import type { EtatAction } from "@/lib/types";

const ROLES = ["admin", "membre", "comptable"] as const;

async function admin() {
  const ctx = await contexte();
  if (!ctx.estAdmin) throw new Error("Réservé aux administrateurs");
  return ctx;
}

export async function inviter(_: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await admin();
    const email = texte(fd, "email").toLowerCase();
    const role = texte(fd, "role") as (typeof ROLES)[number];
    if (!ROLES.includes(role)) throw new Error("Rôle invalide");
    const { error } = await supabase.from("invitations").upsert(
      { entreprise_id: entreprise.id, email, role },
      { onConflict: "entreprise_id,email" },
    );
    if (error) throw new Error(error.message);
    return { ok: `Invitation enregistrée : ${email} y accède en se connectant ou en créant son compte avec cet email.` };
  });
}

export async function annulerInvitation(id: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await admin();
    const { error } = await supabase.from("invitations").delete().eq("id", id).eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.message);
  });
}

export async function retirerMembre(userId: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await admin();
    const { error, count } = await supabase
      .from("membres")
      .delete({ count: "exact" })
      .eq("entreprise_id", entreprise.id)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    if (!count) throw new Error("Impossible de retirer le propriétaire");
  });
}
