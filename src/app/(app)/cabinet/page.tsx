import type { Metadata } from "next";
import Link from "next/link";
import { TableauCabinet } from "@/components/TableauCabinet";
import { contexte } from "@/lib/auth";
import { accesCabinet, normaliserLigne } from "@/lib/cabinet";
import { aujourdhui } from "@/lib/format";

export const metadata: Metadata = { title: "Espace cabinet" };

export default async function PageCabinet() {
  const { supabase, entreprise, adhesions } = await contexte();

  if (!accesCabinet(adhesions)) {
    return (
      <div className="space-y-4">
        <h1 className="titre">Espace cabinet</h1>
        <div className="carte max-w-prose space-y-2 text-sm">
          <p>
            Cet espace réunit sur un seul écran toutes les entreprises que vous suivez : il apparaît dès que vous avez accès à
            plusieurs entreprises, ou à une entreprise en tant qu'expert-comptable.
          </p>
          <p className="text-discret">
            Expert-comptable ? Demandez à chaque client de vous inviter depuis sa page <strong>Équipe</strong> avec votre adresse
            email (rôle « Expert-comptable »). <Link href="/aide#expert-comptable" className="text-accent hover:underline">En savoir plus</Link>
          </p>
        </div>
      </div>
    );
  }

  const jour = aujourdhui();
  const { data, error } = await supabase.rpc("cabinet_synthese", { p_jour: jour });
  if (error) throw new Error(error.message);
  const lignes = ((data ?? []) as Record<string, unknown>[]).map(normaliserLigne);
  const clients = lignes.filter((l) => l.role === "comptable").length;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="titre">Espace cabinet</h1>
        <p className="text-sm text-discret">
          {lignes.length} entreprise(s) suivie(s){clients > 0 && `, dont ${clients} en accès expert-comptable (lecture seule)`}.
          Chiffres à date du jour ; « Ouvrir » bascule l'application sur l'entreprise choisie.{" "}
          <Link href="/aide#expert-comptable" className="text-accent hover:underline">Aide</Link>
        </p>
      </div>
      <TableauCabinet lignes={lignes} courante={entreprise.id} maintenant={new Date().toISOString()} />
    </div>
  );
}
