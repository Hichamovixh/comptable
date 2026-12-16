import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseEnv } from "@/lib/supabase/env";

const ROUTES_PUBLIQUES = ["/", "/p", "/legal", "/tarifs", "/opengraph-image", "/robots.txt", "/sitemap.xml", "/login", "/inscription", "/mot-de-passe", "/auth", "/api/stripe/webhook", "/api/pa/webhook", "/api/cron", "/api/sante", "/modeles"];

export async function proxy(request: NextRequest) {
  // Santé : doit répondre même si la configuration Supabase est absente ou fausse (c'est ce qu'elle signale)
  if (request.nextUrl.pathname === "/api/sante") return NextResponse.next({ request });
  let response = NextResponse.next({ request });
  const { url, key } = supabaseEnv();

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const connecte = Boolean(data?.claims?.sub);
  const chemin = request.nextUrl.pathname;
  const publique = ROUTES_PUBLIQUES.some((r) => chemin === r || chemin.startsWith(`${r}/`));

  if (!connecte && !publique) {
    const cible = request.nextUrl.clone();
    cible.pathname = "/login";
    cible.search = "";
    return NextResponse.redirect(cible);
  }
  if (connecte && (chemin === "/login" || chemin === "/inscription")) {
    const cible = request.nextUrl.clone();
    cible.pathname = "/tableau-de-bord";
    return NextResponse.redirect(cible);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
