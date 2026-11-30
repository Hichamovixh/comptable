"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { EtatAction } from "@/lib/types";

async function origine(): Promise<string> {
  const env = process.env.NEXT_PUBLIC_SITE_URL;
  if (env) return env.replace(/\/$/, "");
  const h = await headers();
  const hote = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (hote.startsWith("localhost") ? "http" : "https");
  return `${proto}://${hote}`;
}

function identifiants(fd: FormData) {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  return { email, password };
}

export async function connexion(_: EtatAction, fd: FormData): Promise<EtatAction> {
  const { email, password } = identifiants(fd);
  if (!email || !password) return { erreur: "Email et mot de passe requis" };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    return { erreur: error.code === "email_not_confirmed" ? "Confirmez votre email (lien reçu)" : "Identifiants invalides" };
  }
  await supabase.rpc("accepter_invitations");
  redirect("/tableau-de-bord");
}

export async function inscription(_: EtatAction, fd: FormData): Promise<EtatAction> {
  const { email, password } = identifiants(fd);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { erreur: "Email invalide" };
  if (password.length < 10) return { erreur: "Mot de passe : 10 caractères minimum" };
  if (fd.get("cgu") !== "on") return { erreur: "Acceptez les conditions d'utilisation" };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${await origine()}/auth/callback?next=/bienvenue` },
  });
  if (error) return { erreur: error.message };
  if (data.session) {
    await supabase.rpc("accepter_invitations");
    redirect("/bienvenue");
  }
  return { ok: "Compte créé : cliquez sur le lien envoyé par email pour l'activer." };
}

export async function motDePasseOublie(_: EtatAction, fd: FormData): Promise<EtatAction> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  if (!email) return { erreur: "Email requis" };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${await origine()}/auth/callback?next=/compte`,
  });
  // Réponse identique que le compte existe ou non (pas d'énumération).
  return { ok: "Si un compte existe, un lien de réinitialisation a été envoyé." };
}

export async function deconnexion(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
