import Link from "next/link";
import { ChampsClient } from "@/components/ChampsClient";
import { FormulaireAction } from "@/components/FormulaireAction";
import { contexte } from "@/lib/auth";
import type { Client } from "@/lib/types";
import { creerClient } from "./actions";

export default async function PageClients() {
  const { supabase, entreprise } = await contexte();
  const { data, error } = await supabase.from("clients").select("*").eq("entreprise_id", entreprise.id).order("nom");
  if (error) throw new Error(error.message);
  const clients = (data ?? []) as Client[];

  return (
    <div className="space-y-4">
      <h1 className="titre">Clients</h1>
      <details className="carte" open={clients.length === 0}>
        <summary className="cursor-pointer font-medium">Nouveau client</summary>
        <FormulaireAction action={creerClient} libelle="Ajouter" className="mt-3">
          <ChampsClient />
        </FormulaireAction>
      </details>
      <div className="carte overflow-x-auto">
        <table className="tableau">
          <thead>
            <tr><th>Nom</th><th>Ville</th><th>Email</th><th /></tr>
          </thead>
          <tbody>
            {clients.map((c) => (
              <tr key={c.id}>
                <td><Link className="text-accent hover:underline" href={`/clients/${c.id}`}>{c.nom}</Link></td>
                <td>{c.ville}</td>
                <td>{c.email}</td>
                <td className="whitespace-nowrap text-right">
                  <Link className="btn mr-1" href={`/devis/nouveau?client=${c.id}`}>+ Devis</Link>
                  <Link className="btn" href={`/factures/nouvelle?client=${c.id}`}>+ Facture</Link>
                </td>
              </tr>
            ))}
            {clients.length === 0 && <tr><td colSpan={4} className="text-discret">Aucun client : il sera créé automatiquement depuis votre premier devis ou facture.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
