import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { COOKIE_ENTREPRISE } from "@/lib/auth";
import { lireIdentite, lireLogo } from "@/lib/identite-serveur";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

/**
 * Logo de l'entreprise courante (aperçu des paramètres, devis et factures imprimables).
 * Lu avec la session de l'utilisateur : la RLS du bucket « logos » limite l'accès aux membres de l'entreprise.
 */
export async function GET() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return new NextResponse("Non authentifié", { status: 401 });

  // Entreprise courante (cookie) validée par l'appartenance, sinon la première, comme dans l'application
  const { data: adhesions } = await supabase.from("membres").select("entreprise_id").eq("user_id", userId).order("created_at");
  const ids = ((adhesions ?? []) as { entreprise_id: string }[]).map((a) => a.entreprise_id);
  const voulu = (await cookies()).get(COOKIE_ENTREPRISE)?.value;
  const entrepriseId = ids.find((id) => id === voulu) ?? ids[0];
  if (!entrepriseId) return new NextResponse("Introuvable", { status: 404 });

  const identite = await lireIdentite(supabase, entrepriseId);
  const logo = await lireLogo(supabase, identite.logo_chemin);
  if (!logo) return new NextResponse("Introuvable", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new NextResponse(new Uint8Array(logo), {
    headers: {
      "Content-Type": "image/png",
      "Content-Length": String(logo.length),
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
