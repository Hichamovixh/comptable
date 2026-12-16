import Link from "next/link";
import { ChampsClient } from "@/components/ChampsClient";
import { EtatVide } from "@/components/EtatVide";
import { FormulaireAction } from "@/components/FormulaireAction";
import { contexte } from "@/lib/auth";
import type { Client } from "@/lib/types";
import { creerClient } from "./actions";

export default async function PageClients() {
  const { supabase, entreprise, peutEcrire } = await contexte();
  const { data, error } = await supabase.from("clients").select("*").eq("entreprise_id", entreprise.id).order("nom");
  if (error) throw new Error(error.message);
  const clients = (data ?? []) as Client[];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="titre mr-auto">Clients</h1>
        {peutEcrire && <Link href="/clients/import" className="btn">Importer un fichier CSV</Link>}
      </div>
      {peutEcrire && (
        <details className="carte" open={clients.length === 0}>
          <summary className="cursor-pointer font-medium">Nouveau client</summary>
          <FormulaireAction action={creerClient} libelle="Ajouter le client" className="mt-3">
            <ChampsClient />
          </FormulaireAction>
        </details>
      )}
      {clients.length === 0 ? (
        <EtatVide
          titre="Aucun client pour l'instant"
          aide="devis"
          actions={peutEcrire ? [{ href: "/devis/nouveau", libelle: "Créer un devis" }, { href: "/factures/nouvelle", libelle: "Créer une facture" }] : []}
        >
          {peutEcrire
            ? "Ajoutez-le avec le formulaire ci-dessus, ou plus simplement depuis votre premier devis ou facture : choisissez « + Nouveau client » et recherchez l'entreprise par son nom ou son SIREN. Il sera ensuite proposé partout."
            : "Les clients apparaîtront ici dès qu'ils seront créés."}
        </EtatVide>
      ) : (
        <div className="carte overflow-x-auto">
          <table className="tableau">
            <thead>
              <tr><th>Nom</th><th>Ville</th><th>Email</th><th><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody>
              {clients.map((c) => (
                <tr key={c.id}>
                  <td><Link className="text-accent hover:underline" href={`/clients/${c.id}`}>{c.nom}</Link></td>
                  <td>{c.ville}</td>
                  <td>{c.email}</td>
                  <td className="whitespace-nowrap text-right">
                    {peutEcrire && (
                      <>
                        <Link className="btn mr-1" href={`/devis/nouveau?client=${c.id}`} aria-label={`Nouveau devis pour ${c.nom}`}>+ Devis</Link>
                        <Link className="btn" href={`/factures/nouvelle?client=${c.id}`} aria-label={`Nouvelle facture pour ${c.nom}`}>+ Facture</Link>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
