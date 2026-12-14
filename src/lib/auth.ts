import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import type { Entreprise, Role } from "./types";

export const COOKIE_ENTREPRISE = "entreprise_courante";

export async function session() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/login");
  return { supabase, userId, email: String(data?.claims?.email ?? "") };
}

type Adhesion = { role: Role; entreprises: Entreprise };

/** Entreprise courante (cookie validé par l'appartenance), sinon la première ; sinon onboarding. */
export async function contexte() {
  const s = await session();
  const { data, error } = await s.supabase
    .from("membres")
    .select("role, entreprises(*)")
    .eq("user_id", s.userId)
    .order("created_at");
  if (error) throw new Error(error.message);
  const adhesions = ((data ?? []) as unknown as Adhesion[]).filter((a) => a.entreprises);
  if (adhesions.length === 0) redirect("/bienvenue");

  const voulu = (await cookies()).get(COOKIE_ENTREPRISE)?.value;
  const courante = adhesions.find((a) => a.entreprises.id === voulu) ?? adhesions[0];
  return {
    ...s,
    entreprise: courante.entreprises,
    role: courante.role,
    peutEcrire: courante.role !== "comptable",
    estAdmin: courante.role === "proprietaire" || courante.role === "admin",
    adhesions: adhesions.map((a) => ({ id: a.entreprises.id, nom: a.entreprises.raison_sociale, role: a.role })),
  };
}

/** Pour les mutations : refuse le rôle lecture seule avant même la RLS. */
export async function contexteEcriture() {
  const ctx = await contexte();
  if (!ctx.peutEcrire) throw new Error("Accès en lecture seule");
  return ctx;
}

export function messageErreur(e: unknown): string {
  if (e && typeof e === "object" && "message" in e && typeof e.message === "string") {
    if (/row-level security|Accès refusé/i.test(e.message)) {
      return "Action impossible : accès en lecture seule ou abonnement inactif (voir Abonnement)";
    }
    // Messages techniques (anglais) traduits en consignes compréhensibles
    if (/duplicate key value/i.test(e.message)) return "Cet élément existe déjà : vérifiez qu'il n'a pas été saisi deux fois.";
    if (/violates foreign key constraint/i.test(e.message)) return "Suppression impossible : cet élément est utilisé ailleurs (devis, facture, dépense…).";
    if (/violates (check|not-null) constraint|invalid input syntax/i.test(e.message)) return "Valeur refusée : vérifiez les montants, les dates et les champs obligatoires.";
    if (/fetch failed|failed to fetch|network|ECONNREFUSED|ETIMEDOUT/i.test(e.message)) return "Connexion au serveur impossible : vérifiez votre connexion internet puis réessayez.";
    return e.message;
  }
  return "Erreur inattendue";
}

export function texte(fd: FormData, cle: string, max = 500): string {
  const v = fd.get(cle);
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

export function nombre(fd: FormData, cle: string): number {
  const v = Number(String(fd.get(cle) ?? "").replace(",", ".").replace(/\s/g, ""));
  if (!Number.isFinite(v)) throw new Error(`Nombre invalide (champ « ${cle.replaceAll("_", " ")} ») : utilisez des chiffres, avec une virgule pour les décimales`);
  return v;
}

export function dateOuNull(fd: FormData, cle: string): string | null {
  const v = texte(fd, cle, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}
