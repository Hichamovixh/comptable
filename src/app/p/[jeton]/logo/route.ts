import { NextResponse } from "next/server";
import { logoPublic } from "@/lib/identite-serveur";

export const runtime = "nodejs";

/**
 * Logo de l'entreprise pour le lien client et les emails. Servi par le serveur APRÈS validation du jeton
 * (aucune adresse de stockage exposée) ; seulement pour un devis ou une facture émise partagés par ce jeton.
 */
export async function GET(_: Request, ctx: RouteContext<"/p/[jeton]/logo">) {
  const { jeton } = await ctx.params;
  const logo = await logoPublic(jeton);
  if (!logo) return new NextResponse("Introuvable", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new NextResponse(new Uint8Array(logo), {
    headers: {
      "Content-Type": "image/png",
      "Content-Length": String(logo.length),
      // Adresse versionnée (?v=) : un logo remplacé change d'adresse
      "Cache-Control": "public, max-age=86400",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
