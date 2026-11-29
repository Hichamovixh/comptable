import Link from "next/link";
import { contexte } from "@/lib/auth";
import { dateFr, eur, LIBELLE_STATUT_DEVIS } from "@/lib/format";
import type { Devis } from "@/lib/types";

type Ligne = Devis & { clients: { nom: string } | null };

export default async function PageDevis() {
  const { supabase, entreprise } = await contexte();
  const { data, error } = await supabase
    .from("devis")
    .select("*, clients(nom)")
    .eq("entreprise_id", entreprise.id)
    .order("date_devis", { ascending: false })
    .order("numero", { ascending: false });
  if (error) throw new Error(error.message);
  const devis = (data ?? []) as Ligne[];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="titre">Devis</h1>
        <Link href="/devis/nouveau" className="btn-primaire">Nouveau devis</Link>
      </div>
      <div className="carte overflow-x-auto">
        <table className="tableau">
          <thead>
            <tr><th>Numéro</th><th>Date</th><th>Client</th><th>Objet</th><th>Statut</th><th className="num">HT</th><th className="num">TTC</th></tr>
          </thead>
          <tbody>
            {devis.map((d) => (
              <tr key={d.id}>
                <td><Link className="text-accent hover:underline" href={`/devis/${d.id}`}>{d.numero}</Link></td>
                <td>{dateFr(d.date_devis)}</td>
                <td>{d.clients?.nom}</td>
                <td>{d.objet}</td>
                <td><span className="pastille">{d.facture_id ? "Facturé" : LIBELLE_STATUT_DEVIS[d.statut]}</span></td>
                <td className="num">{eur(d.total_ht)}</td>
                <td className="num">{eur(d.total_ttc)}</td>
              </tr>
            ))}
            {devis.length === 0 && <tr><td colSpan={7} className="text-discret">Aucun devis.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
