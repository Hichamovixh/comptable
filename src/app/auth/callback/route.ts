import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const suite = searchParams.get("next") ?? "/tableau-de-bord";
  // Redirection interne uniquement (pas d'open redirect)
  const cible = suite.startsWith("/") && !suite.startsWith("//") ? suite : "/tableau-de-bord";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      await supabase.rpc("accepter_invitations");
      return NextResponse.redirect(`${origin}${cible}`);
    }
  }
  return NextResponse.redirect(`${origin}/login`);
}
