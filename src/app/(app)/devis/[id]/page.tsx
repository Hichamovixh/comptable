import Link from "next/link";
import { notFound } from "next/navigation";
import { FormDevis } from "@/components/FormDevis";
import { FormulaireAction } from "@/components/FormulaireAction";
import { contexte } from "@/lib/auth";
import { listerArticles, listerClients } from "@/lib/requetes";
import type { Devis } from "@/lib/types";
import { convertirDevis, modifierDevis, supprimerDevis } from "../actions";

export default async function PageDevisDetail(props: PageProps<"/devis/[id]">) {
  const { id } = await props.params;
  const { supabase, entreprise, peutEcrire } = await contexte();
  const [{ data }, clients, articles] = await Promise.all([
    supabase.from("devis").select("*").eq("id", id).eq("entreprise_id", entreprise.id).maybeSingle(),
    listerClients(),
    listerArticles(),
  ]);
  if (!data) notFound();
  const d = data as Devis;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="titre mr-auto">Devis {d.numero}</h1>
        <Link href={`/imprimer/devis/${d.id}`} className="btn" target="_blank">Aperçu / PDF</Link>
        {d.facture_id ? (
          <Link href={`/factures/${d.facture_id}`} className="btn-primaire">Voir la facture</Link>
        ) : !peutEcrire ? null : (
          <FormulaireAction action={convertirDevis.bind(null, d.id)} libelle="Convertir en facture" confirmation="Créer une facture brouillon depuis ce devis ?">
            {null}
          </FormulaireAction>
        )}
      </div>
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
