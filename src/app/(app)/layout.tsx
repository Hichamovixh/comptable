import type { Metadata } from "next";
import Link from "next/link";
import { deconnexion } from "@/app/login/actions";
import { Navigation } from "@/components/Navigation";
import { SelecteurEntreprise } from "@/components/SelecteurEntreprise";
import { abonnementValide, joursRestants } from "@/lib/abonnement";
import { contexte } from "@/lib/auth";
import { accesCabinet } from "@/lib/cabinet";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function LayoutApp({ children }: LayoutProps<"/">) {
  const { entreprise, adhesions, peutEcrire, email } = await contexte();
  const joursEssai = joursRestants(entreprise.essai_fin);
  const valide = abonnementValide(entreprise);

  const bandeau = !valide ? (
    <div className="no-print border-b border-danger bg-surface px-4 py-1.5 text-center text-xs text-danger">
      Abonnement inactif : espace en lecture seule. <Link href="/abonnement" className="underline">Choisir une offre</Link>
    </div>
  ) : entreprise.abonnement_statut === "essai" || !peutEcrire ? (
    <div className="no-print border-b border-bord bg-surface px-4 py-1.5 text-center text-xs text-discret">
      {!peutEcrire && "Accès expert-comptable : lecture seule. "}
      {entreprise.abonnement_statut === "essai" && (
        <>Essai gratuit : {joursEssai} jour(s) restant(s). <Link href="/abonnement" className="underline">Voir les offres</Link></>
      )}
    </div>
  ) : null;

  return (
    <div className="min-h-screen lg:flex">
      <Navigation
        cabinet={accesCabinet(adhesions)}
        entete={<SelecteurEntreprise courante={entreprise.id} adhesions={adhesions} />}
        pied={
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs text-discret" title={email}>{email}</span>
            <form action={deconnexion}>
              <button type="submit" className="btn px-2 py-1 text-xs">Déconnexion</button>
            </form>
          </div>
        }
      />
      <div className="min-w-0 flex-1">
        {bandeau}
        <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
      </div>
    </div>
  );
}
