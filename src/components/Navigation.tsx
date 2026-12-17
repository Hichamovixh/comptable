"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useState, type ReactNode } from "react";

type Lien = { href: string; label: string; icone: string };
type Groupe = { titre: string; liens: Lien[] };

export const GROUPES: Groupe[] = [
  {
    titre: "Activité",
    liens: [
      { href: "/tableau-de-bord", label: "Tableau de bord", icone: "◧" },
      { href: "/devis", label: "Devis", icone: "✎" },
      { href: "/factures", label: "Factures", icone: "▤" },
      { href: "/factures/recurrentes", label: "Récurrentes", icone: "↻" },
      { href: "/relances", label: "Relances", icone: "⏰" },
      { href: "/clients", label: "Clients", icone: "☺" },
      { href: "/catalogue", label: "Catalogue", icone: "☰" },
    ],
  },
  {
    titre: "Argent",
    liens: [
      { href: "/depenses", label: "Dépenses", icone: "↘" },
      { href: "/factures-recues", label: "Factures reçues", icone: "↙" },
      { href: "/e-reporting", label: "E-reporting", icone: "⇪" },
      { href: "/banque", label: "Banque", icone: "⇄" },
      { href: "/trajets", label: "Trajets (IK)", icone: "⛟" },
      { href: "/tva", label: "TVA", icone: "%" },
      { href: "/declarations", label: "Déclarations", icone: "⎙" },
    ],
  },
  {
    titre: "Pilotage",
    liens: [
      { href: "/tresorerie", label: "Trésorerie", icone: "≈" },
      { href: "/simulateur", label: "Salaire / dividendes", icone: "⚖" },
    ],
  },
  {
    titre: "Comptabilité",
    liens: [
      { href: "/journal", label: "Journal & FEC", icone: "≡" },
      { href: "/immobilisations", label: "Immobilisations", icone: "▣" },
      { href: "/etats", label: "Bilan & clôture", icone: "◩" },
    ],
  },
  {
    titre: "Réglages",
    liens: [
      { href: "/parametres", label: "Entreprise", icone: "⚙" },
      { href: "/equipe", label: "Équipe", icone: "⚇" },
      { href: "/abonnement", label: "Abonnement", icone: "★" },
      { href: "/compte", label: "Mon compte", icone: "◉" },
      { href: "/aide", label: "Aide", icone: "?" },
    ],
  },
];

/** Espace cabinet : affiché seulement aux utilisateurs qui suivent plusieurs entreprises ou un dossier client. */
export const GROUPE_CABINET: Groupe = {
  titre: "Cabinet",
  liens: [{ href: "/cabinet", label: "Mes entreprises", icone: "▦" }],
};

function groupes(cabinet: boolean): Groupe[] {
  return cabinet ? [GROUPE_CABINET, ...GROUPES] : GROUPES;
}

function actif(chemin: string, href: string): boolean {
  return chemin === href || chemin.startsWith(`${href}/`);
}

/** Lien actif = préfixe le plus long correspondant au chemin. */
function lienActif(chemin: string, liste: Groupe[]): string | undefined {
  return liste.flatMap((g) => g.liens.map((l) => l.href)).filter((h) => actif(chemin, h)).sort((a, b) => b.length - a.length)[0];
}

function Liens({ chemin, liste, surClic }: { chemin: string; liste: Groupe[]; surClic?: () => void }) {
  const courant = lienActif(chemin, liste);
  const prefixe = useId();
  return (
    <div className="space-y-3">
      {liste.map((g, i) => (
        <div key={g.titre}>
          <p id={`${prefixe}-groupe-${i}`} className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-discret">{g.titre}</p>
          <ul className="space-y-0.5" aria-labelledby={`${prefixe}-groupe-${i}`}>
            {g.liens.map((l) => {
              const a = l.href === courant;
              return (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    onClick={surClic}
                    aria-current={a ? "page" : undefined}
                    className={`flex items-center gap-2 rounded-md px-2 py-1 text-sm ${a ? "bg-accent/10 font-medium text-accent" : "text-texte hover:bg-fond"}`}
                  >
                    <span aria-hidden className="w-4 text-center text-discret">{l.icone}</span>
                    {l.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** Barre latérale (ordinateur) + menu déroulant (mobile), onglet actif mis en évidence. */
export function Navigation({ entete, pied, cabinet = false }: { entete: ReactNode; pied: ReactNode; cabinet?: boolean }) {
  const chemin = usePathname();
  const [ouvert, setOuvert] = useState(false);
  const liste = groupes(cabinet);
  const hrefCourant = lienActif(chemin, liste);
  const courant = liste.flatMap((g) => g.liens).find((l) => l.href === hrefCourant);

  return (
    <>
      {/* Mobile */}
      <div className="no-print sticky top-0 z-20 border-b border-bord bg-surface lg:hidden">
        <div className="flex items-center gap-2 px-4 py-2">
          <div className="min-w-0 flex-1">{entete}</div>
          <button
            type="button"
            className="btn"
            aria-expanded={ouvert}
            aria-controls="menu-mobile"
            aria-label={ouvert ? "Fermer le menu" : `Ouvrir le menu (page actuelle : ${courant?.label ?? "aucune"})`}
            onClick={() => setOuvert(!ouvert)}
          >
            <span aria-hidden>{ouvert ? "✕" : "☰"}</span> {ouvert ? "Fermer" : (courant?.label ?? "Menu")}
          </button>
        </div>
        {ouvert && (
          <nav id="menu-mobile" aria-label="Menu principal" className="max-h-[75vh] overflow-y-auto border-t border-bord px-4 py-3">
            <Liens chemin={chemin} liste={liste} surClic={() => setOuvert(false)} />
            <div className="mt-4 border-t border-bord pt-3">{pied}</div>
          </nav>
        )}
      </div>

      {/* Ordinateur */}
      <aside className="no-print sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-bord bg-surface lg:flex">
        <div className="border-b border-bord p-3">{entete}</div>
        <nav aria-label="Menu principal" className="flex-1 overflow-y-auto p-3">
          <Liens chemin={chemin} liste={liste} />
        </nav>
        <div className="border-t border-bord p-3">{pied}</div>
      </aside>
    </>
  );
}
