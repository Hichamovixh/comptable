import Link from "next/link";
import { MARQUE } from "@/lib/marque";

const LIENS = [
  { href: "/#fonctionnalites", libelle: "Fonctionnalités" },
  { href: "/#facture-electronique", libelle: "Facture électronique" },
  { href: "/#expert-comptable", libelle: "Expert-comptable" },
];

/** En-tête commun aux pages publiques (accueil, tarifs, pages légales). Statique : un visiteur connecté
 * qui clique sur « Connexion » est renvoyé vers son espace par le proxy. */
export function EnTetePublic() {
  return (
    <>
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:text-sm focus:shadow"
      >
        Aller au contenu
      </a>
      <header className="sticky top-0 z-40 border-b border-bord bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/85">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:gap-6">
          <Link href="/" className="min-w-0 truncate text-lg font-semibold tracking-tight">
            {MARQUE.nom}
          </Link>
          <nav aria-label="Navigation principale" className="ml-auto flex items-center gap-3 text-sm sm:gap-5">
            {LIENS.map((l) => (
              <Link key={l.href} href={l.href} className="hidden text-discret hover:text-texte lg:inline">
                {l.libelle}
              </Link>
            ))}
            <Link href="/tarifs" className="text-discret hover:text-texte">
              Tarifs
            </Link>
            <Link href="/login" className="text-discret hover:text-texte">
              Connexion
            </Link>
            <Link href="/inscription" className="btn-primaire whitespace-nowrap">
              Essai gratuit
            </Link>
          </nav>
        </div>
      </header>
    </>
  );
}
