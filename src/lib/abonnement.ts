/** Règles d'abonnement (miroir de la fonction SQL abonnement_valide) et traduction des statuts Stripe. Module pur. */
import type { Entreprise } from "./types";

export type StatutAbonnement = "essai" | "actif" | "impaye" | "annule";
export const DELAI_GRACE_JOURS = 14;

export function abonnementValide(e: Pick<Entreprise, "abonnement_statut" | "essai_fin" | "abonnement_fin">, maintenant = new Date()): boolean {
  switch (e.abonnement_statut) {
    case "essai":
      return e.essai_fin >= maintenant.toISOString().slice(0, 10);
    case "actif":
      return true;
    case "impaye": {
      const fin = e.abonnement_fin ? new Date(e.abonnement_fin) : maintenant;
      return fin.getTime() + DELAI_GRACE_JOURS * 86_400_000 >= maintenant.getTime();
    }
    default:
      return false;
  }
}

/** Statut Stripe (subscription.status) → statut interne. */
export function statutDepuisStripe(statut: string): StatutAbonnement {
  switch (statut) {
    case "active":
    case "trialing":
      return "actif";
    case "past_due":
    case "unpaid":
    case "incomplete":
      return "impaye";
    default:
      return "annule"; // canceled, incomplete_expired, paused
  }
}

export function planDepuisPrix(priceId: string | undefined, prix: Record<string, string | undefined>): string | null {
  if (!priceId) return null;
  const trouve = Object.entries(prix).find(([, id]) => id && id === priceId);
  return trouve ? trouve[0] : null;
}

type ItemAbonnement = { current_period_end?: number; price?: { id?: string } };
type AbonnementStripe = { status: string; current_period_end?: number; items?: { data?: ItemAbonnement[] }; metadata?: Record<string, string> };

/** Fin de période : sur l'item depuis l'API 2025-03, sur l'abonnement avant. */
export function finDePeriode(sub: AbonnementStripe): Date | null {
  const s = sub.items?.data?.[0]?.current_period_end ?? sub.current_period_end;
  return typeof s === "number" ? new Date(s * 1000) : null;
}

export function joursRestants(dateIso: string, maintenant = new Date()): number {
  return Math.ceil((new Date(dateIso).getTime() - maintenant.getTime()) / 86_400_000);
}
