import type { Metadata } from "next";
import "./globals.css";
import { MARQUE } from "@/lib/marque";

export const metadata: Metadata = {
  title: { default: MARQUE.nom, template: `%s · ${MARQUE.nom}` },
  description: MARQUE.accroche,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
