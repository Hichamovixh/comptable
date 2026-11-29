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
            <tr><th>Code</th><th>Nom</th><th>SIREN</th><th>Ville</th><th>Email</th></tr>
          </thead>
          <tbody>
            {clients.map((c) => (
              <tr key={c.id}>
                <td>{c.code}</td>
                <td><Link className="text-accent hover:underline" href={`/clients/${c.id}`}>{c.nom}</Link></td>
                <td>{c.siren || "—"}</td>
                <td>{c.ville}</td>
                <td>{c.email}</td>
              </tr>
            ))}
            {clients.length === 0 && <tr><td colSpan={5} className="text-discret">Aucun client.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
