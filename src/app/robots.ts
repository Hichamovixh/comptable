import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const base = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "");
  return {
    rules: [{ userAgent: "*", allow: ["/", "/legal/"], disallow: ["/api/", "/imprimer/", "/tableau-de-bord", "/factures", "/devis", "/clients"] }],
    sitemap: base ? `${base}/sitemap.xml` : undefined,
  };
}
