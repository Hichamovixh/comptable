import Link from "next/link";
import { EtatVide } from "@/components/EtatVide";
import { contexte } from "@/lib/auth";
import { dateFr, eur } from "@/lib/format";
import type { Modele } from "@/components/FormModele";

const FREQ: Record<string, string> = { mensuel: "/ mois", trimestriel: "/ trimestre", annuel: "/ an" };

export default async function PageRecurrentes() {
  const { supabase, entreprise, peutEcrire } = await contexte();
  const { data, error } = await supabase
    .from("modeles_recurrents")
    .select("*, clients(nom)")
    .eq("entreprise_id", entreprise.id)
    .order("actif", { ascending: false })
    .order("prochaine_date");
  if (error) throw new Error(error.message);
  const modeles = (data ?? []) as (Modele & { clients: { nom: string } | null })[];
  const mensuelHt = modeles
    .filter((m) => m.actif)
    .reduce((t, m) => t + Number(m.total_ht) / (m.frequence === "trimestriel" ? 3 : m.frequence === "annuel" ? 12 : 1), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h1 className="titre">Factures récurrentes</h1>
          <p className="text-sm text-discret">Abonnements, maintenance, infogérance : la facture part toute seule chaque période.</p>
        </div>
        {peutEcrire && <Link href="/factures/recurrentes/nouveau" className="btn-primaire">Nouvelle récurrence</Link>}
      </div>
      {modeles.length > 0 && (
        <div className="carte text-sm">Revenu récurrent : <strong>{eur(mensuelHt)} HT / mois</strong> ({eur(mensuelHt * 12)} HT / an)</div>
      )}
      {modeles.length === 0 ? (
        <EtatVide
          titre="Aucune facturation récurrente"
          aide="recurrentes"
          actions={peutEcrire ? [{ href: "/factures/recurrentes/nouveau", libelle: "Créer une récurrence", primaire: true }, { href: "/factures", libelle: "Partir d'une facture existante" }] : []}
        >
          Pour un abonnement, une maintenance ou un forfait mensuel : définissez une fois le client, les lignes et la fréquence, la facture est
          ensuite créée automatiquement à chaque période. Astuce : depuis une facture émise, cliquez sur « Rendre récurrente ».
        </EtatVide>
      ) : (
        <div className="carte overflow-x-auto">
          <table className="tableau">
            <thead><tr><th>Récurrence</th><th>Client</th><th className="num">Montant HT</th><th>Prochaine</th><th>Mode</th><th>État</th></tr></thead>
            <tbody>
              {modeles.map((m) => (
                <tr key={m.id}>
                  <td><Link href={`/factures/recurrentes/${m.id}`} className="text-accent hover:underline">{m.nom || m.objet || "Sans nom"}</Link></td>
                  <td>{m.clients?.nom}</td>
                  <td className="num">{eur(m.total_ht)} {FREQ[m.frequence]}</td>
                  <td>{m.actif ? dateFr(m.prochaine_date) : "—"}</td>
                  <td className="text-xs">{m.envoyer_auto ? "Émise et envoyée" : m.emettre_auto ? "Émise automatiquement" : "Brouillon à valider"}</td>
                  <td>
                    {m.derniere_erreur ? <span className="pastille border-danger text-danger">À vérifier</span>
                      : m.actif ? <span className="pastille border-succes text-succes">Active</span> : <span className="pastille">Suspendue</span>}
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
