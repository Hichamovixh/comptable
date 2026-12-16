import type { NextConfig } from "next";

const dev = process.env.NODE_ENV === "development";

/** Origine Supabase (connexions navigateur éventuelles, temps réel) : seule exception à « self ». */
function origineSupabase(): string[] {
  try {
    const u = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
    return [u.origin, `${u.protocol === "https:" ? "wss:" : "ws:"}//${u.host}`];
  } catch {
    return [];
  }
}

/**
 * Politique de sécurité du contenu, compatible avec l'application réelle : tout est servi par le site
 * (scripts Next, styles Tailwind, QR codes en SVG intégré), les appels à Supabase et Stripe sont faits par le
 * serveur ; seuls les retours de formulaire vers Stripe (paiement, portail client) quittent le site.
 * 'unsafe-inline' : scripts d'hydratation et styles en ligne de Next.js (pas de nonce, pages statiques conservées).
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self' ${origineSupabase().join(" ")}${dev ? " ws: wss:" : ""}`.trim(),
  // Aperçu PDF des factures reçues : URL signée du stockage Supabase uniquement
  `frame-src 'self' ${origineSupabase().slice(0, 1).join("")}`.trim(),
  `object-src ${origineSupabase()[0] ?? "'none'"}`,
  "base-uri 'self'",
  "form-action 'self' https://checkout.stripe.com https://billing.stripe.com",
  "frame-ancestors 'none'",
  ...(process.env.NEXT_PUBLIC_SITE_URL?.startsWith("https://") ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securite = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  // PDFKit lit ses métriques de police et son profil ICC sur disque : pas de bundling
  serverExternalPackages: ["pdfkit"],
  poweredByHeader: false,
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
    return [
      { source: "/:path*", headers: securite },
      // Pages : CSP. Les routes /api (JSON, PDF, FEC) n'en ont pas besoin et le lecteur PDF du navigateur s'en accommode mal.
      { source: "/((?!api/).*)", headers: [{ key: "Content-Security-Policy", value: csp }] },
    ];
  },
};

export default nextConfig;
