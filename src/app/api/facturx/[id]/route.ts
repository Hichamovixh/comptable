import { NextResponse, type NextRequest } from "next/server";
import { exemplaireFacturX, xmlFacture, type FactureArchivable } from "@/lib/facturx/archive";
import { nomFichierFacture } from "@/lib/facturx/chemin";
import { createClient } from "@/lib/supabase/server";
import type { Client, Entreprise } from "@/lib/types";

export const runtime = "nodejs";

type Ligne = FactureArchivable & { clients: Client; entreprises: Entreprise };

function reponse(contenu: Uint8Array, type: string, nom: string, telecharger: boolean) {
  return new NextResponse(contenu as BodyInit, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `${telecharger ? "attachment" : "inline"}; filename="${nom}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function GET(request: NextRequest, ctx: RouteContext<"/api/facturx/[id]">) {
  const { id } = await ctx.params;
  const format = request.nextUrl.searchParams.get("format") === "xml" ? "xml" : "pdf";
  const telecharger = request.nextUrl.searchParams.get("dl") === "1";

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return new NextResponse("Non authentifié", { status: 401 });

  // Contrôle d'accès : RLS, la facture n'est lisible que par les membres de son entreprise
  // (expert-comptable compris). Tout ce qui suit ne porte que sur cette facture.
  const { data, error } = await supabase
    .from("factures")
    .select("*, clients(*), entreprises(*), origine:facture_origine_id(numero, date_emission)")
    .eq("id", id)
    .maybeSingle();
  if (error) return new NextResponse(error.message, { status: 500 });
  if (!data) return new NextResponse("Introuvable", { status: 404 });
  const f = data as Ligne;
  if (f.statut !== "emise" || !f.numero) {
    return new NextResponse("Factur-X disponible uniquement pour une facture émise", { status: 409 });
  }

  try {
    if (format === "xml") {
      const xml = xmlFacture(f, f.entreprises, f.clients);
      return reponse(new TextEncoder().encode(xml), "application/xml; charset=utf-8", nomFichierFacture(f.numero, "xml"), true);
    }
    // Exemplaire archivé, ou généré puis archivé par le serveur (jamais par l'utilisateur)
    const pdf = await exemplaireFacturX(supabase, f, f.entreprises, f.clients);
    return reponse(new Uint8Array(pdf), "application/pdf", nomFichierFacture(f.numero, "pdf"), telecharger);
  } catch (e) {
    return new NextResponse(e instanceof Error ? e.message : "Erreur Factur-X", { status: 422 });
  }
}
