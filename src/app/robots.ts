import type { MetadataRoute } from "next";
import { urlAbsolue, urlSite } from "@/lib/vitrine";

/** Seules les pages publiques sont explorables ; l'espace client et les liens de partage ne le sont pas. */
export default function robots(): MetadataRoute.Robots {
  const configuree = Boolean(process.env.NEXT_PUBLIC_SITE_URL?.trim());
  const base = urlSite();
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/tarifs", "/legal/"],
        disallow: [
          "/api/",
          "/p/",
          "/imprimer/",
          "/auth/",
          "/bienvenue",
          "/mot-de-passe",
          "/tableau-de-bord",
          "/factures",
          "/devis",
          "/clients",
          "/cabinet",
          "/parametres",
          "/abonnement",
        ],
      },
    ],
    sitemap: configuree ? urlAbsolue("/sitemap.xml", base) : undefined,
    host: configuree ? base.origin : undefined,
  };
}
