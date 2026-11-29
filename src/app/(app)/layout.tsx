import Link from "next/link";
import { deconnexion } from "@/app/login/actions";
import { SelecteurEntreprise } from "@/components/SelecteurEntreprise";
import { contexte } from "@/lib/auth";

const LIENS = [
  { href: "/", label: "Tableau de bord" },
  { href: "/devis", label: "Devis" },
  { href: "/factures", label: "Factures" },
  { href: "/depenses", label: "Dépenses" },
  { href: "/banque", label: "Banque" },
  { href: "/clients", label: "Clients" },
  { href: "/tva", label: "TVA" },
  { href: "/journal", label: "Comptabilité" },
  { href: "/etats", label: "Bilan" },
  { href: "/parametres", label: "Paramètres" },
  { href: "/equipe", label: "Équipe" },
] as const;

export default async function LayoutApp({ children }: LayoutProps<"/">) {
  const { entreprise, adhesions, peutEcrire } = await contexte();
  const joursEssai = Math.ceil((new Date(entreprise.essai_fin).getTime() - Date.now()) / 86_400_000);

  return (
    <div className="min-h-screen">
      <header className="no-print border-b border-bord bg-surface">
        <nav className="mx-auto flex max-w-6xl flex-wrap items-center gap-1 px-4 py-2">
          <SelecteurEntreprise courante={entreprise.id} adhesions={adhesions} />
          {LIENS.map((l) => (
            <Link key={l.href} href={l.href} className="rounded-md px-2 py-1 text-sm text-discret hover:bg-fond hover:text-texte">
              {l.label}
            </Link>
          ))}
          <div className="ml-auto flex items-center gap-2">
            <Link href="/compte" className="text-sm text-discret hover:text-texte">Compte</Link>
            <form action={deconnexion}>
              <button type="submit" className="btn">Déconnexion</button>
            </form>
          </div>
        </nav>
        {(entreprise.plan === "essai" || !peutEcrire) && (
          <div className="border-t border-bord bg-fond px-4 py-1 text-center text-xs text-discret">
            {!peutEcrire && "Accès expert-comptable : lecture seule. "}
            {entreprise.plan === "essai" &&
              (joursEssai > 0 ? `Essai gratuit : ${joursEssai} jour(s) restant(s).` : "Période d'essai terminée.")}
          </div>
        )}
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
