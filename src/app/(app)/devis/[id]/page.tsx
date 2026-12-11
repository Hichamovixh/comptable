import Link from "next/link";
import { notFound } from "next/navigation";
import { FormDevis } from "@/components/FormDevis";
import { BoutonEnvoyer } from "@/components/BoutonEnvoyer";
import { FormulaireAction } from "@/components/FormulaireAction";
import { etatPartage } from "../../documents/envoi";
import { dateFr } from "@/lib/format";
import { contexte } from "@/lib/auth";
import { listerArticles, listerClients } from "@/lib/requetes";
import type { Devis } from "@/lib/types";
import { convertirDevis, dupliquerDevis, modifierDevis, supprimerDevis } from "../actions";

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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="titre mr-auto">Devis {d.numero}</h1>
        <Link href={`/imprimer/devis/${d.id}`} className="btn" target="_blank">Aperçu / PDF</Link>
        {peutEcrire && (
          <FormulaireAction action={dupliquerDevis.bind(null, d.id)} libelle="Dupliquer" variante="normal">{null}</FormulaireAction>
        )}
        {peutEcrire && !d.facture_id && <BoutonEnvoyer type="devis" id={d.id} />}
        {d.facture_id ? (
          <Link href={`/factures/${d.facture_id}`} className="btn-primaire">Voir la facture</Link>
        ) : !peutEcrire ? null : (
          <FormulaireAction action={convertirDevis.bind(null, d.id)} libelle="Convertir en facture" confirmation="Créer une facture brouillon depuis ce devis ?">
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
              Envoyé le {dateFr(partage.envoye_le.slice(0, 10))}{partage.envoye_a && ` à ${partage.envoye_a}`}
              {partage.vu_le ? ` · consulté ${partage.vues} fois (1re fois le ${dateFr(partage.vu_le.slice(0, 10))})` : " · pas encore consulté"}
            </p>
          )}
        </div>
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
