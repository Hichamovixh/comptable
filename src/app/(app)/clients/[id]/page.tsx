import Link from "next/link";
import { notFound } from "next/navigation";
import { ChampsClient } from "@/components/ChampsClient";
import { FormulaireAction } from "@/components/FormulaireAction";
import { contexte } from "@/lib/auth";
import { COULEUR_ETAT, etatFacture, LIBELLE_ETAT, resteDu, type FactureAvecPaiements } from "@/lib/factures";
import { aujourdhui, dateFr, eur, LIBELLE_STATUT_DEVIS } from "@/lib/format";
import type { Client, Devis } from "@/lib/types";
import { modifierClient, supprimerClient } from "../actions";

export default async function PageClient(props: PageProps<"/clients/[id]">) {
  const { id } = await props.params;
  const { supabase, entreprise, peutEcrire } = await contexte();
  const [{ data }, { data: f }, { data: d }] = await Promise.all([
    supabase.from("clients").select("*").eq("id", id).eq("entreprise_id", entreprise.id).maybeSingle(),
    supabase.from("factures").select("*, paiements(montant), avoirs:factures!facture_origine_id(total_ttc, statut), clients(nom, email)").eq("client_id", id).order("created_at", { ascending: false }),
    supabase.from("devis").select("*").eq("client_id", id).order("date_devis", { ascending: false }),
  ]);
  if (!data) notFound();
  const c = data as Client;
  const factures = (f ?? []) as FactureAvecPaiements[];
  const devis = (d ?? []) as Devis[];
  const jour = aujourdhui();
  const emises = factures.filter((x) => x.statut === "emise");
  const ca = emises.reduce((t, x) => t + (x.type === "avoir" ? -1 : 1) * Number(x.total_ht), 0);
  const reste = emises.filter((x) => x.type === "facture").reduce((t, x) => t + resteDu(x), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="titre mr-auto">{c.nom} <span className="text-sm font-normal text-discret">{c.code}</span></h1>
        {peutEcrire && (
          <>
            <Link href={`/devis/nouveau?client=${c.id}`} className="btn">+ Devis</Link>
            <Link href={`/factures/nouvelle?client=${c.id}`} className="btn-primaire">+ Facture</Link>
          </>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="carte"><p className="etiquette">Chiffre d'affaires HT</p><p className="text-xl font-semibold tabular-nums">{eur(ca)}</p></div>
        <div className="carte"><p className="etiquette">Reste à encaisser</p><p className={`text-xl font-semibold tabular-nums ${reste > 0 ? "text-danger" : ""}`}>{eur(reste)}</p></div>
        <div className="carte"><p className="etiquette">Documents</p><p className="text-xl font-semibold">{emises.length} facture(s) · {devis.length} devis</p></div>
      </div>

      <section className="carte overflow-x-auto">
        <h2 className="mb-2 font-medium">Historique</h2>
        <table className="tableau">
          <thead><tr><th>Document</th><th>Date</th><th>Objet</th><th>État</th><th className="num">TTC</th></tr></thead>
          <tbody>
            {factures.map((x) => {
              const etat = etatFacture(x, jour);
              return (
                <tr key={x.id}>
                  <td><Link className="text-accent hover:underline" href={`/factures/${x.id}`}>{x.type === "avoir" ? "Avoir" : "Facture"} {x.numero ?? "(brouillon)"}</Link></td>
                  <td>{dateFr(x.date_emission)}</td>
                  <td>{x.objet}</td>
                  <td><span className={`pastille ${COULEUR_ETAT[etat]}`}>{LIBELLE_ETAT[etat]}</span></td>
                  <td className="num">{eur(x.total_ttc)}</td>
                </tr>
              );
            })}
            {devis.map((x) => (
              <tr key={x.id}>
                <td><Link className="text-accent hover:underline" href={`/devis/${x.id}`}>Devis {x.numero}</Link></td>
                <td>{dateFr(x.date_devis)}</td>
                <td>{x.objet}</td>
                <td><span className="pastille">{x.facture_id ? "Facturé" : LIBELLE_STATUT_DEVIS[x.statut]}</span></td>
                <td className="num">{eur(x.total_ttc)}</td>
              </tr>
            ))}
            {factures.length + devis.length === 0 && (
              <tr>
                <td colSpan={5} className="text-discret">
                  Aucun document pour ce client.
                  {peutEcrire && <> <Link href={`/devis/nouveau?client=${c.id}`} className="text-accent hover:underline">Faire un devis</Link> ou <Link href={`/factures/nouvelle?client=${c.id}`} className="text-accent hover:underline">une facture</Link>.</>}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <details className="carte" open={!c.adresse}>
        <summary className="cursor-pointer font-medium">Coordonnées</summary>
        {peutEcrire ? (
          <FormulaireAction action={modifierClient.bind(null, c.id)} className="mt-3" libelle="Enregistrer les coordonnées">
            <ChampsClient c={c} />
          </FormulaireAction>
        ) : (
          // Expert-comptable (lecture seule) : coordonnées consultables, non modifiables
          <fieldset disabled className="mt-3"><ChampsClient c={c} /></fieldset>
        )}
      </details>
      {peutEcrire && (
        <FormulaireAction action={supprimerClient.bind(null, c.id)} libelle="Supprimer le client" variante="danger" confirmation={`Supprimer le client « ${c.nom} » ? Impossible s'il a déjà des devis ou des factures.`}>
          {null}
        </FormulaireAction>
      )}
    </div>
  );
}
