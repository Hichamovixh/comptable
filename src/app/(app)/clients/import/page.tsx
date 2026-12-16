import type { Metadata } from "next";
import Link from "next/link";
import { ImportCsv } from "@/components/ImportCsv";
import { contexte } from "@/lib/auth";
import { importerClients } from "./actions";

export const metadata: Metadata = { title: "Importer des clients" };

export default async function PageImportClients() {
  const { supabase, entreprise, peutEcrire } = await contexte();
  const { data, error } = await supabase.from("clients").select("nom, siren").eq("entreprise_id", entreprise.id);
  if (error) throw new Error(error.message);

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm"><Link href="/clients" className="text-accent hover:underline">← Clients</Link></p>
        <h1 className="titre">Importer des clients</h1>
        <p className="text-sm text-discret">
          Depuis l'export de votre ancien logiciel ou un tableau Excel enregistré au format CSV (point-virgule, virgule ou tabulation ;
          UTF-8 ou Windows-1252). Les doublons sont repérés par SIREN, puis par nom.{" "}
          <a href="/modeles/modele-clients.csv" download className="text-accent hover:underline">Télécharger le modèle CSV</a>
        </p>
      </div>
      {peutEcrire ? (
        <ImportCsv type="clients" action={importerClients} existants={(data ?? []) as { nom: string; siren: string }[]} />
      ) : (
        <p className="carte text-sm">Accès en lecture seule : l'import est réservé aux utilisateurs qui peuvent modifier l'entreprise.</p>
      )}
    </div>
  );
}
