import Link from "next/link";
import { MARQUE } from "@/lib/marque";
import { Valeur } from "./Valeur";

const PRODUIT = [
  { href: "/#fonctionnalites", libelle: "Fonctionnalités" },
  { href: "/#facture-electronique", libelle: "Facture électronique 2026-2027" },
  { href: "/#expert-comptable", libelle: "Espace expert-comptable" },
  { href: "/tarifs", libelle: "Tarifs" },
  { href: "/inscription", libelle: "Créer un compte" },
  { href: "/login", libelle: "Connexion" },
];

const LEGAL = [
  { href: "/legal/mentions-legales", libelle: "Mentions légales" },
  { href: "/legal/cgu", libelle: "Conditions d'utilisation" },
  { href: "/legal/cgv", libelle: "Conditions de vente" },
  { href: "/legal/confidentialite", libelle: "Confidentialité" },
  { href: "/legal/sous-traitance", libelle: "Accord de sous-traitance (RGPD)" },
  { href: "/legal/cookies", libelle: "Cookies" },
];

export function PiedPublic() {
  return (
    <footer className="border-t border-bord bg-surface">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 text-sm sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr]">
        <div className="max-w-sm">
          <p className="text-base font-semibold">{MARQUE.nom}</p>
          <p className="mt-2 text-discret">{MARQUE.accroche}</p>
          <p className="mt-4 text-discret">
            Une question ? <a href={`mailto:${MARQUE.emailSupport}`} className="text-accent underline-offset-2 hover:underline">{MARQUE.emailSupport}</a>
          </p>
        </div>
        <nav aria-label="Produit">
          <h2 className="font-semibold">Produit</h2>
          <ul className="mt-3 space-y-2">
            {PRODUIT.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="text-discret hover:text-texte">{l.libelle}</Link>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label="Informations légales">
          <h2 className="font-semibold">Informations légales</h2>
          <ul className="mt-3 space-y-2">
            {LEGAL.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="text-discret hover:text-texte">{l.libelle}</Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="border-t border-bord">
        <p className="mx-auto max-w-6xl px-4 py-4 text-xs text-discret">
          {MARQUE.nom} est édité par <Valeur v={MARQUE.editeur.raisonSociale} />. Prix indiqués hors taxes, service réservé aux professionnels.
        </p>
      </div>
    </footer>
  );
}
