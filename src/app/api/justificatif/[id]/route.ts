import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(_: Request, ctx: RouteContext<"/api/justificatif/[id]">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return new NextResponse("Non authentifié", { status: 401 });

  // RLS : seules les dépenses des entreprises du membre sont lisibles
  const { data } = await supabase.from("depenses").select("justificatif_path").eq("id", id).maybeSingle();
  const chemin = (data as { justificatif_path: string | null } | null)?.justificatif_path;
  if (!chemin) return new NextResponse("Introuvable", { status: 404 });

  const { data: signe, error } = await supabase.storage.from("justificatifs").createSignedUrl(chemin, 60);
  if (error || !signe) return new NextResponse("Indisponible", { status: 500 });
  return NextResponse.redirect(signe.signedUrl);
}
