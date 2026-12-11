import Link from "next/link";
import { notFound } from "next/navigation";
import { FormModele, type Modele } from "@/components/FormModele";
import { FormulaireAction } from "@/components/FormulaireAction";
import { contexte } from "@/lib/auth";
import { emailConfigure } from "@/lib/email";
import { dateFr, eur } from "@/lib/format";
import { listerArticles, listerClients } from "@/lib/requetes";
import { basculerModele, genererMaintenant, modifierModele, supprimerModele } from "../actions";

type Generee = { date_prevue: string; facture_id: string | null; factures: { numero: string | null; statut: string; total_ttc: number } | null };

export default async function PageRecurrence(props: PageProps<"/factures/recurrentes/[id]">) {
  const { id } = await props.params;
  const { supabase, entreprise, peutEcrire } = await contexte();
  const [{ data }, { data: g }, clients, articles] = await Promise.all([
    supabase.from("modeles_recurrents").select("*").eq("id", id).eq("entreprise_id", entreprise.id).maybeSingle(),
    supabase.from("recurrences_generees").select("date_prevue, facture_id, factures(numero, statut, total_ttc)").eq("modele_id", id).order("date_prevue", { ascending: false }).limit(24),
    listerClients(),
    listerArticles(),
  ]);
  if (!data) notFound();
  const m = data as Modele;
  const generees = (g ?? []) as unknown as Generee[];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="titre mr-auto">{m.nom || m.objet || "Facturation récurrente"}</h1>
        {peutEcrire && (
          <>
            <FormulaireAction action={genererMaintenant.bind(null, m.id)} libelle="Générer maintenant" variante="normal" confirmation="Créer dès maintenant la facture de la prochaine période ?">{null}</FormulaireAction>
            <FormulaireAction action={basculerModele.bind(null, m.id, !m.actif)} libelle={m.actif ? "Suspendre" : "Reprendre"} variante="normal">{null}</FormulaireAction>
          </>
        )}
      </div>
      <div className="carte text-sm">
        {m.actif ? <>Prochaine facture le <strong>{dateFr(m.prochaine_date)}</strong> — {eur(m.total_ttc)} TTC</> : <>Facturation suspendue</>}
        {" · "}{m.nb_generees} facture(s) générée(s)
        {m.derniere_erreur && <p className="mt-1 text-danger">Dernière émission automatique impossible : {m.derniere_erreur}. La facture est restée en brouillon.</p>}
      </div>
      {peutEcrire ? (
        <FormModele
          action={modifierModele.bind(null, m.id)}
          clients={clients}
          articles={articles}
          franchise={entreprise.regime_tva === "franchise"}
          envoiDirect={emailConfigure()}
          modele={m}
        />
      ) : null}
      {generees.length > 0 && (
        <section className="carte overflow-x-auto">
          <h2 className="mb-2 font-medium">Historique</h2>
          <table className="tableau">
            <tbody>
              {generees.map((x) => (
                <tr key={x.date_prevue}>
                  <td>{dateFr(x.date_prevue)}</td>
                  <td>{x.facture_id ? <Link className="text-accent hover:underline" href={`/factures/${x.facture_id}`}>{x.factures?.numero ?? "Brouillon"}</Link> : "Supprimée"}</td>
                  <td className="num">{x.factures ? eur(x.factures.total_ttc) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {peutEcrire && (
        <FormulaireAction action={supprimerModele.bind(null, m.id)} libelle="Supprimer la récurrence" variante="danger" confirmation="Supprimer cette récurrence ? Les factures déjà émises sont conservées.">{null}</FormulaireAction>
      )}
    </div>
  );
}
