"use server";

import { origine } from "@/lib/origine";
import { redirect } from "next/navigation";
import { contexte } from "@/lib/auth";
import type { CodeOffre } from "@/lib/marque";
import { prixStripe, stripe } from "@/lib/stripe";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { EtatAction } from "@/lib/types";


async function clientStripe() {
  const ctx = await contexte();
  if (!ctx.estAdmin) throw new Error("Réservé aux administrateurs de l'entreprise");
  const e = ctx.entreprise;
  if (e.stripe_customer_id) return { ctx, customer: e.stripe_customer_id };
  const c = await stripe().customers.create(
    {
      name: e.raison_sociale,
      email: e.email || ctx.email,
      address: { line1: e.adresse || undefined, postal_code: e.code_postal || undefined, city: e.ville || undefined, country: "FR" },
      tax_id_data: e.tva_intra ? [{ type: "eu_vat", value: e.tva_intra }] : undefined,
      metadata: { entreprise_id: e.id, siren: e.siren },
      preferred_locales: ["fr"],
    },
    { idempotencyKey: `client-${e.id}` },
  );
  const { error } = await supabaseAdmin().rpc("maj_abonnement", { p_entreprise: e.id, p_customer: c.id });
  if (error) throw new Error(error.message);
  return { ctx, customer: c.id };
}

export async function souscrire(offre: CodeOffre): Promise<EtatAction> {
  let url: string | null = null;
  try {
    if (offre !== "solo" && offre !== "pro") throw new Error("Offre indisponible");
    const prix = prixStripe()[offre];
    if (!prix) throw new Error("Offre indisponible");
    const { ctx, customer } = await clientStripe();
    if (ctx.entreprise.abonnement_statut === "actif") throw new Error("Abonnement déjà actif : utilisez « Gérer mon abonnement »");
    // Impayé : régulariser l'abonnement existant (sinon second abonnement facturé en parallèle)
    if (ctx.entreprise.abonnement_statut === "impaye") throw new Error("Paiement en attente : régularisez-le via « Gérer mon abonnement »");
    const base = await origine();
    const session = await stripe().checkout.sessions.create({
      mode: "subscription",
      customer,
      client_reference_id: ctx.entreprise.id,
      line_items: [{ price: prix, quantity: 1 }],
      subscription_data: { metadata: { entreprise_id: ctx.entreprise.id } },
      metadata: { entreprise_id: ctx.entreprise.id },
      automatic_tax: { enabled: false },
      tax_id_collection: { enabled: true },
      customer_update: { name: "auto", address: "auto" },
      billing_address_collection: "required",
      allow_promotion_codes: true,
      locale: "fr",
      success_url: `${base}/abonnement?retour=ok`,
      cancel_url: `${base}/abonnement`,
    });
    url = session.url;
  } catch (e) {
    return { erreur: e instanceof Error ? e.message : "Paiement indisponible" };
  }
  if (!url) return { erreur: "Session de paiement indisponible" };
  redirect(url);
}

export async function gererAbonnement(): Promise<EtatAction> {
  let url: string;
  try {
    const { customer } = await clientStripe();
    const portail = await stripe().billingPortal.sessions.create({ customer, return_url: `${await origine()}/abonnement`, locale: "fr" });
    url = portail.url;
  } catch (e) {
    return { erreur: e instanceof Error ? e.message : "Portail indisponible" };
  }
  redirect(url);
}
