"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export const DOCUMENTS_LEGAUX = [
  { href: "/legal/mentions-legales", libelle: "Mentions légales" },
  { href: "/legal/cgu", libelle: "Conditions générales d'utilisation" },
  { href: "/legal/cgv", libelle: "Conditions générales de vente" },
  { href: "/legal/confidentialite", libelle: "Politique de confidentialité" },
  { href: "/legal/sous-traitance", libelle: "Accord de sous-traitance (RGPD)" },
  { href: "/legal/cookies", libelle: "Cookies" },
] as const;

/** Sommaire des documents légaux, avec la page courante signalée (aria-current). */
export function NavLegale() {
  const chemin = usePathname();
  return (
    <nav aria-label="Documents légaux">
      <ul className="flex flex-wrap gap-2 text-sm lg:flex-col lg:gap-1">
        {DOCUMENTS_LEGAUX.map((d) => {
          const actif = chemin === d.href;
          return (
            <li key={d.href}>
              <Link
                href={d.href}
                aria-current={actif ? "page" : undefined}
                className={`block rounded-md border px-2.5 py-1.5 lg:border-0 ${actif ? "border-accent bg-accent/10 font-medium text-texte" : "border-bord text-discret hover:text-texte"}`}
              >
                {d.libelle}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
