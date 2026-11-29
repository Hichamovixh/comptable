import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Compta SASU",
  description: "Devis, factures, dépenses, TVA et FEC pour une SASU",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
