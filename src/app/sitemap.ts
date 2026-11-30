import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return ["", "/inscription", "/legal/mentions-legales", "/legal/conditions", "/legal/confidentialite"].map((p) => ({ url: `${base}${p}` }));
}
