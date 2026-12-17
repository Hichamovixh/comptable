import { NextResponse, type NextRequest } from "next/server";
import { contexte } from "@/lib/auth";
import { declarationsVersCsv } from "@/lib/declarations/csv";
import { construireExport } from "@/lib/declarations/export";

/** Export CSV d'une déclaration préparée (TVA, liasse ou IS), avec le détail des comptes sources. */
export async function GET(request: NextRequest) {
  const { supabase, entreprise } = await contexte();
  const sp: Record<string, string> = {};
  for (const cle of ["type", "formulaire", "debut", "fin", "annee", "rythme", "base", "n"]) {
    const v = request.nextUrl.searchParams.get(cle);
    if (v !== null) sp[cle] = v.slice(0, 20);
  }
  try {
    const x = await construireExport(supabase, entreprise, sp);
    if (!x) return new NextResponse("Paramètres invalides", { status: 400 });
    return new NextResponse(declarationsVersCsv(x.declarations), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${x.nomFichier.replace(/[^\w.-]/g, "_")}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return new NextResponse(e instanceof Error ? e.message : "Erreur", { status: 500 });
  }
}
