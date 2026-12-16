import type { Metadata } from "next";
import "./globals.css";
import { MARQUE } from "@/lib/marque";
import { urlSite } from "@/lib/vitrine";

export const metadata: Metadata = {
  metadataBase: urlSite(),
  title: { default: MARQUE.nom, template: `%s · ${MARQUE.nom}` },
  description: MARQUE.accroche,
  applicationName: MARQUE.nom,
  openGraph: { type: "website", locale: "fr_FR", siteName: MARQUE.nom },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
