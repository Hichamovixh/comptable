import type { Metadata } from "next";
import Link from "next/link";
import { ImportCsv } from "@/components/ImportCsv";
import { contexte } from "@/lib/auth";
import { importerCatalogue } from "./actions";

export const metadata: Metadata = { title: "Importer le catalogue" };

export default async function PageImportCatalogue() {
  const { supabase, entreprise, peutEcrire } = await contexte();
  const { data, error } = await supabase.from("articles").select("cle").eq("entreprise_id", entreprise.id);
  if (error) throw new Error(error.message);
  const franchise = entreprise.regime_tva === "franchise";

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm"><Link href="/catalogue" className="text-accent hover:underline">← Catalogue</Link></p>
        <h1 className="titre">Importer le catalogue de prestations</h1>
        <p className="text-sm text-discret">
          Une ligne par prestation : désignation, prix unitaire HT, unité et taux de TVA (0, 2,1, 5,5, 10 ou 20 %).
          {franchise && " Franchise en base de TVA : les taux sont ramenés à 0 %."}{" "}
          <a href="/modeles/modele-catalogue.csv" download className="text-accent hover:underline">Télécharger le modèle CSV</a>
        </p>
      </div>
      {peutEcrire ? (
        <ImportCsv type="catalogue" action={importerCatalogue} existants={((data ?? []) as { cle: string }[]).map((a) => a.cle)} franchise={franchise} />
      ) : (
        <p className="carte text-sm">Accès en lecture seule : l'import est réservé aux utilisateurs qui peuvent modifier l'entreprise.</p>
      )}
    </div>
  );
}
