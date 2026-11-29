import { NextResponse, type NextRequest } from "next/server";
import { genererCII } from "@/lib/facturx/cii";
import { genererPdfFacturX } from "@/lib/facturx/pdf";
import { mentionsFacture, partiesFacture } from "@/lib/mentions";
import { createClient } from "@/lib/supabase/server";
import type { Client, Entreprise, Facture } from "@/lib/types";

export const runtime = "nodejs";

type Ligne = Facture & {
  facturx_path: string | null;
  clients: Client;
  entreprises: Entreprise;
  origine: { numero: string; date_emission: string } | null;
};

function nomFichier(numero: string, ext: string): string {
  return `${numero.replace(/[^A-Za-z0-9_-]/g, "_")}.${ext}`;
}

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

  // RLS : la facture n'est lisible que par les membres de son entreprise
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

  // 1) Exemplaire archivé : servi tel quel (l'XML est extrait à la volée côté client si besoin)
  if (format === "pdf" && f.facturx_path) {
    const { data: fichier, error: errDl } = await supabase.storage.from("factures").download(f.facturx_path);
    if (!errDl && fichier) {
      return reponse(new Uint8Array(await fichier.arrayBuffer()), "application/pdf", nomFichier(f.numero, "pdf"), telecharger);
    }
  }

  const { emetteur, client } = partiesFacture(f, f.entreprises, f.clients);
  let xml: string;
  try {
    xml = genererCII({ facture: f, emetteur, client, origine: f.origine });
  } catch (e) {
    return new NextResponse(e instanceof Error ? e.message : "Erreur Factur-X", { status: 422 });
  }

  if (format === "xml") {
    return reponse(new TextEncoder().encode(xml), "application/xml; charset=utf-8", nomFichier(f.numero, "xml"), true);
  }

  const { infos, mentions } = mentionsFacture(f, emetteur, client, f.origine);
  const pdf = await genererPdfFacturX({ facture: f, emetteur, client, infos, mentions, xml });

  // 2) Première génération : archivage write-once (échec silencieux pour un rôle lecture seule)
  const chemin = `${f.entreprise_id}/${f.date_emission?.slice(0, 4)}/${nomFichier(f.numero, "pdf")}`;
  const { error: errUp } = await supabase.storage.from("factures").upload(chemin, pdf, {
    contentType: "application/pdf",
    upsert: false,
  });
  if (!errUp) {
    await supabase.from("factures").update({ facturx_path: chemin }).eq("id", f.id).is("facturx_path", null);
  }

  return reponse(new Uint8Array(pdf), "application/pdf", nomFichier(f.numero, "pdf"), telecharger);
}
