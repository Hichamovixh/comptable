import "server-only";
import Stripe from "stripe";
import type { CodeOffre } from "./marque";

let client: Stripe | null = null;

export function stripeConfigure(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET && prixStripe().solo && process.env.SUPABASE_SECRET_KEY);
}

export function stripe(): Stripe {
  const cle = process.env.STRIPE_SECRET_KEY;
  if (!cle) throw new Error("Paiement non configuré (STRIPE_SECRET_KEY)");
  client ??= new Stripe(cle, { appInfo: { name: "compta-saas" } });
  return client;
}

export function prixStripe(): Record<CodeOffre, string | undefined> {
  return { solo: process.env.STRIPE_PRICE_SOLO, pro: process.env.STRIPE_PRICE_PRO };
}
