import Link from "next/link";
import { MARQUE } from "@/lib/marque";

export default function LayoutLegal({ children }: LayoutProps<"/legal">) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-bord bg-surface">
        <div className="mx-auto flex max-w-3xl items-center gap-4 px-4 py-3">
          <Link href="/" className="font-semibold">{MARQUE.nom}</Link>
          <nav className="ml-auto flex gap-3 text-sm text-discret">
            <Link href="/legal/mentions-legales">Mentions légales</Link>
            <Link href="/legal/conditions">Conditions</Link>
            <Link href="/legal/confidentialite">Confidentialité</Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-10 text-sm leading-relaxed [&_h1]:mb-4 [&_h1]:text-2xl [&_h1]:font-semibold [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_p]:mb-3">
        {MARQUE.editeur.raisonSociale.startsWith("[") && (
          <p className="rounded-md border border-danger p-3 text-danger">
            Brouillon : informations de l'éditeur à compléter dans src/lib/marque.ts et texte à faire valider par un juriste avant ouverture au public.
          </p>
        )}
        {children}
      </main>
    </div>
  );
}
