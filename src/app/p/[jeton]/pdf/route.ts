import { NextResponse } from "next/server";
import { genererCII } from "@/lib/facturx/cii";
import { genererPdfFacturX } from "@/lib/facturx/pdf";
import { habillagePublic, logoPublic } from "@/lib/identite-serveur";
import { mentionsFacture } from "@/lib/mentions";
import { lireDocumentPublic } from "@/lib/public";
import { cleSecreteConfiguree, supabaseAdmin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

/**
 * Exemplaire Factur-X archivé de la facture partagée par ce jeton (le même que celui téléchargé dans
 * l'application et joint aux emails). Appelé seulement APRÈS validation du jeton par document_public :
 * le chemin d'archive, jamais exposé au public, est lu côté serveur (clé secrète) par une fonction
 * interne limitée à la facture émise de ce jeton. null : pas d'archive (ou installation sans clé secrète).
 */
async function exemplaireArchive(jeton: string): Promise<Buffer | null> {
  if (!cleSecreteConfiguree()) return null;
  try {
    const admin = supabaseAdmin();
    const { data: chemin, error } = await admin.rpc("_archive_facture_publique", { p_jeton: jeton });
    if (error) throw new Error(error.message);
    if (typeof chemin !== "string" || !chemin) return null;
    const { data, error: e2 } = await admin.storage.from("factures").download(chemin);
    if (e2 || !data) throw new Error(e2?.message ?? "archive introuvable");
    return Buffer.from(await data.arrayBuffer());
  } catch (e) {
    // Archive illisible : le document est régénéré à l'identique (données figées à l'émission)
    console.error("PDF public : archive Factur-X", e instanceof Error ? e.message : e);
    return null;
  }
}

export async function GET(_: Request, ctx: RouteContext<"/p/[jeton]/pdf">) {
  const { jeton } = await ctx.params;
  const doc = await lireDocumentPublic(jeton, false);
  if (!doc || doc.type !== "facture") return new NextResponse("Introuvable", { status: 404 });
  const f = doc.document;

  let pdf = await exemplaireArchive(jeton);
  if (!pdf) {
    // Contenu identique à l'original : données figées à l'émission
    const emetteur = f.societe_snapshot ? { ...doc.entreprise, ...f.societe_snapshot } : doc.entreprise;
    const client = f.client_snapshot ?? doc.client;
    const xml = genererCII({ facture: f, emetteur, client, origine: doc.origine });
    const { infos, mentions } = mentionsFacture(f, emetteur, client, doc.origine);
    const [habillage, logo] = await Promise.all([createClient().then((s) => habillagePublic(s, jeton)), logoPublic(jeton)]);
    pdf = await genererPdfFacturX({ facture: f, emetteur, client, infos, mentions, xml, logo, couleur: habillage.couleur });
  }
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${String(f.numero).replace(/[^A-Za-z0-9_-]/g, "_")}.pdf"`,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
