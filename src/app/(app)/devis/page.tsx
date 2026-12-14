import Link from "next/link";
import { EtatVide } from "@/components/EtatVide";
import { contexte } from "@/lib/auth";
import { dateFr, eur, LIBELLE_STATUT_DEVIS } from "@/lib/format";
import type { Devis } from "@/lib/types";

type Ligne = Devis & { clients: { nom: string } | null };

export default async function PageDevis() {
  const { supabase, entreprise, peutEcrire } = await contexte();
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
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="titre mr-auto">Devis</h1>
        {peutEcrire && <Link href="/devis/nouveau" className="btn-primaire">Nouveau devis</Link>}
      </div>
      {devis.length === 0 ? (
        <EtatVide
          titre="Aucun devis pour l'instant"
          aide="devis"
          actions={peutEcrire ? [{ href: "/devis/nouveau", libelle: "Créer mon premier devis", primaire: true }] : []}
        >
          Un devis se prépare en deux minutes : choisissez (ou créez) le client, ajoutez vos lignes, puis envoyez-le.
          Votre client peut l'accepter en ligne, et vous le transformez en facture en un clic.
        </EtatVide>
      ) : (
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
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
