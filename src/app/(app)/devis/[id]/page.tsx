import Link from "next/link";
import { notFound } from "next/navigation";
import { FormDevis } from "@/components/FormDevis";
import { BoutonEnvoyer } from "@/components/BoutonEnvoyer";
import { FormulaireAction } from "@/components/FormulaireAction";
import { etatPartage } from "../../documents/envoi";
import { dateFr, eur, jourParis } from "@/lib/format";
import { contexte } from "@/lib/auth";
import { listerArticles, listerClients } from "@/lib/requetes";
import type { Devis } from "@/lib/types";
import { convertirDevis, creerAcompte, dupliquerDevis, modifierDevis, supprimerDevis } from "../actions";

export default async function PageDevisDetail(props: PageProps<"/devis/[id]">) {
  const { id } = await props.params;
  const { supabase, entreprise, peutEcrire } = await contexte();
  const [{ data }, clients, articles] = await Promise.all([
    supabase.from("devis").select("*").eq("id", id).eq("entreprise_id", entreprise.id).maybeSingle(),
    listerClients(),
    listerArticles(),
  ]);
  if (!data) notFound();
  const d = data as Devis & { reponse_le: string | null; reponse_par: string | null; reponse_commentaire: string | null };
  const partage = await etatPartage("devis", d.id);
  const { data: ac } = await supabase
    .from("factures")
    .select("id, numero, statut, total_ht, total_ttc, date_emission")
    .eq("entreprise_id", entreprise.id)
    .eq("devis_id", d.id)
    .eq("est_acompte", true)
    .order("created_at");
  const acomptes = (ac ?? []) as { id: string; numero: string | null; statut: string; total_ht: number; total_ttc: number; date_emission: string | null }[];
  // Avoirs émis sur les acomptes : la part créditée n'est ni déduite du solde ni comptée dans le plafond
  const { data: av } = acomptes.length
    ? await supabase
        .from("factures")
        .select("facture_origine_id, total_ht")
        .eq("entreprise_id", entreprise.id)
        .eq("type", "avoir")
        .eq("statut", "emise")
        .in("facture_origine_id", acomptes.map((a) => a.id))
    : { data: [] };
  const creditHt = ((av ?? []) as { total_ht: number }[]).reduce((t, a) => t + Number(a.total_ht), 0);
  const dejaHt = acomptes.reduce((t, a) => t + Number(a.total_ht), 0) - creditHt;
  const resteHt = Number(d.total_ht) - dejaHt;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="titre mr-auto">Devis {d.numero}</h1>
        <Link href={`/imprimer/devis/${d.id}`} className="btn" target="_blank" aria-label="Aperçu et PDF (nouvel onglet)">Aperçu / PDF</Link>
        {peutEcrire && (
          <FormulaireAction action={dupliquerDevis.bind(null, d.id)} libelle="Dupliquer" variante="normal">{null}</FormulaireAction>
        )}
        {peutEcrire && !d.facture_id && <BoutonEnvoyer type="devis" id={d.id} />}
        {d.facture_id ? (
          <Link href={`/factures/${d.facture_id}`} className="btn-primaire">Voir la facture</Link>
        ) : !peutEcrire ? null : (
          <FormulaireAction action={convertirDevis.bind(null, d.id)} libelle={acomptes.length ? "Facture de solde" : "Convertir en facture"} confirmation={acomptes.length ? "Créer la facture de solde (acomptes émis déduits) ?" : "Créer une facture brouillon depuis ce devis ?"}>
            {null}
          </FormulaireAction>
        )}
      </div>
      {(d.reponse_le || partage?.envoye_le) && (
        <div className="carte text-sm">
          {d.reponse_le && (
            <p className={d.statut === "accepte" ? "font-medium text-succes" : "font-medium text-danger"}>
              {d.statut === "refuse" ? "Refusé" : "Accepté en ligne"} par {d.reponse_par} le {dateFr(d.reponse_le.slice(0, 10))}
              {d.reponse_commentaire && ` — « ${d.reponse_commentaire} »`}
            </p>
          )}
          {partage?.envoye_le && (
            <p className="text-discret">
              Envoyé le {dateFr(jourParis(partage.envoye_le))}{partage.envoye_a && ` à ${partage.envoye_a}`}
              {partage.vu_le ? ` · consulté ${partage.vues} fois (1re fois le ${dateFr(partage.vu_le.slice(0, 10))})` : " · pas encore consulté"}
            </p>
          )}
        </div>
      )}
      {(acomptes.length > 0 || (peutEcrire && !d.facture_id && d.statut !== "refuse" && resteHt > 0)) && (
        <section className="carte space-y-2 text-sm">
          <h2 className="font-medium">Acomptes</h2>
          {acomptes.map((a) => (
            <p key={a.id}>
              <Link href={`/factures/${a.id}`} className="text-accent hover:underline">{a.numero ?? "Brouillon"}</Link>
              {a.date_emission && ` du ${dateFr(a.date_emission)}`} — {eur(a.total_ht)} HT ({eur(a.total_ttc)} TTC)
              {a.statut === "brouillon" && <span className="ml-1 pastille">à émettre</span>}
            </p>
          ))}
          {acomptes.length > 0 && (
            <p className="text-discret">Total facturé en acomptes : {eur(dejaHt)} HT sur {eur(d.total_ht)} HT{creditHt > 0 ? ` (net de ${eur(creditHt)} HT annulés par avoir)` : ""}. La facture finale déduira automatiquement les acomptes émis, hors part annulée par avoir.</p>
          )}
          {peutEcrire && !d.facture_id && d.statut !== "refuse" && resteHt > 0.005 && (
            <FormulaireAction action={creerAcompte.bind(null, d.id)} libelle="Créer la facture d'acompte" variante="normal" className="flex flex-wrap items-end gap-2">
              <label className="text-sm">
                <span className="etiquette">Acompte (% du devis)</span>
                <input name="pourcentage" type="number" min={1} max={99} step="any" defaultValue={acomptes.length ? Math.min(30, Math.floor((resteHt / Number(d.total_ht)) * 100)) : 30} className="champ w-28" required />
              </label>
            </FormulaireAction>
          )}
        </section>
      )}
      {d.facture_id || !peutEcrire ? (
        <p className="carte text-sm">{d.facture_id ? "Ce devis a été converti en facture : il n'est plus modifiable." : "Accès en lecture seule."}</p>
      ) : (
        <>
          <FormDevis action={modifierDevis.bind(null, d.id)} clients={clients} franchise={entreprise.regime_tva === "franchise"} articles={articles} devis={d} />
          <FormulaireAction action={supprimerDevis.bind(null, d.id)} libelle="Supprimer le devis" variante="danger" confirmation="Supprimer définitivement ce devis ?">
            {null}
          </FormulaireAction>
        </>
      )}
    </div>
  );
}
