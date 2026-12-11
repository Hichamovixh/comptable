import { NextResponse } from "next/server";
import { genererCII } from "@/lib/facturx/cii";
import { genererPdfFacturX } from "@/lib/facturx/pdf";
import { mentionsFacture } from "@/lib/mentions";
import { lireDocumentPublic } from "@/lib/public";

export const runtime = "nodejs";

export async function GET(_: Request, ctx: RouteContext<"/p/[jeton]/pdf">) {
  const { jeton } = await ctx.params;
  const doc = await lireDocumentPublic(jeton, false);
  if (!doc || doc.type !== "facture") return new NextResponse("Introuvable", { status: 404 });
  const f = doc.document;
  // Contenu identique à l'original : données figées à l'émission
  const emetteur = f.societe_snapshot ? { ...doc.entreprise, ...f.societe_snapshot } : doc.entreprise;
  const client = f.client_snapshot ?? doc.client;
  const xml = genererCII({ facture: f, emetteur, client, origine: doc.origine });
  const { infos, mentions } = mentionsFacture(f, emetteur, client, doc.origine);
  const pdf = await genererPdfFacturX({ facture: f, emetteur, client, infos, mentions, xml });
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${String(f.numero).replace(/[^A-Za-z0-9_-]/g, "_")}.pdf"`,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex",
    },
  });
}
