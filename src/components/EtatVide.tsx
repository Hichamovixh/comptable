import Link from "next/link";
import type { ReactNode } from "react";

type Action = { href: string; libelle: string; primaire?: boolean };

/** Liste vide : explique quoi faire et propose l'action directe (composant serveur). */
export function EtatVide({
  titre,
  children,
  actions = [],
  aide,
}: {
  titre: string;
  children?: ReactNode;
  actions?: Action[];
  /** Ancre de la page d'aide (ex. « devis ») */
  aide?: string;
}) {
  return (
    <div className="carte flex flex-col items-start gap-2 border-dashed py-6 sm:items-center sm:text-center">
      <p className="font-medium">{titre}</p>
      {children && <div className="max-w-prose text-sm text-discret">{children}</div>}
      {(actions.length > 0 || aide) && (
        <div className="mt-1 flex flex-wrap items-center gap-2 sm:justify-center">
          {actions.map((a) => (
            <Link key={a.href + a.libelle} href={a.href} className={a.primaire ? "btn-primaire" : "btn"}>
              {a.libelle}
            </Link>
          ))}
          {aide && (
            <Link href={`/aide#${aide}`} className="text-sm text-accent hover:underline">
              Lire le guide
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
