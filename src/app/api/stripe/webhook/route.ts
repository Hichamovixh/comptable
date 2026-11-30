import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { finDePeriode, planDepuisPrix, statutDepuisStripe } from "@/lib/abonnement";
import { prixStripe, stripe } from "@/lib/stripe";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const SUIVIS = new Set([
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.payment_failed",
  "invoice.paid",
]);

async function synchroniser(subscriptionId: string, entrepriseConnue?: string) {
  const sub = await stripe().subscriptions.retrieve(subscriptionId);
  const entrepriseId = entrepriseConnue ?? sub.metadata?.entreprise_id;
  if (!entrepriseId) throw new Error(`Abonnement ${sub.id} sans entreprise_id`);
  const customer = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const statut = statutDepuisStripe(sub.status);
  const plan = planDepuisPrix(sub.items.data[0]?.price?.id, prixStripe());
  const fin = finDePeriode(sub as unknown as Parameters<typeof finDePeriode>[0]);
  const { error } = await supabaseAdmin().rpc("maj_abonnement", {
    p_entreprise: entrepriseId,
    p_customer: customer,
    p_subscription: sub.id,
    p_statut: statut,
    p_plan: statut === "annule" ? null : plan,
    p_fin: fin?.toISOString() ?? null,
  });
  if (error) throw new Error(error.message);
}

export async function POST(request: NextRequest) {
  const signature = request.headers.get("stripe-signature");
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!signature || !secret) return new NextResponse("Signature absente", { status: 400 });

  let evenement: Stripe.Event;
  try {
    evenement = await stripe().webhooks.constructEventAsync(await request.text(), signature, secret);
  } catch {
    return new NextResponse("Signature invalide", { status: 400 });
  }
  if (!SUIVIS.has(evenement.type)) return NextResponse.json({ recu: true, ignore: true });

  try {
    const objet = evenement.data.object as unknown as Record<string, unknown>;
    if (evenement.type === "checkout.session.completed") {
      const s = objet as unknown as Stripe.Checkout.Session;
      const sub = typeof s.subscription === "string" ? s.subscription : s.subscription?.id;
      if (sub) await synchroniser(sub, s.client_reference_id ?? s.metadata?.entreprise_id ?? undefined);
    } else if (evenement.type.startsWith("customer.subscription.")) {
      await synchroniser(String(objet.id));
    } else {
      // Factures d'abonnement : la souscription porte l'état à jour
      const inv = objet as { parent?: { subscription_details?: { subscription?: string | { id: string } } }; subscription?: string | { id: string } };
      const ref = inv.parent?.subscription_details?.subscription ?? inv.subscription;
      const sub = typeof ref === "string" ? ref : ref?.id;
      if (sub) await synchroniser(sub);
    }
  } catch (e) {
    // 500 → Stripe réessaie automatiquement
    console.error("Webhook Stripe", evenement.type, e instanceof Error ? e.message : e);
    return new NextResponse("Erreur de traitement", { status: 500 });
  }
  return NextResponse.json({ recu: true });
}
