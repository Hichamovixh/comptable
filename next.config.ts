import type { NextConfig } from "next";

const securite = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  // PDFKit lit ses métriques de police et son profil ICC sur disque : pas de bundling
  serverExternalPackages: ["pdfkit"],
  // Polices et profil ICC lus sur disque par PDFKit (Factur-X) : inclus pour toutes les routes serveur.
  // Clés = globs picomatch : « /** » évite le piège des crochets ([id] serait lu comme une classe de caractères).
  outputFileTracingIncludes: {
    "/**": ["./assets/polices/**", "./node_modules/pdfkit/js/data/**"],
  },
  experimental: {
    serverActions: { bodySizeLimit: "11mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securite }];
  },
};

export default nextConfig;
