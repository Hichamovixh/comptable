import { notFound } from "next/navigation";
import { ChampsClient } from "@/components/ChampsClient";
import { FormulaireAction } from "@/components/FormulaireAction";
import { contexte } from "@/lib/auth";
import type { Client } from "@/lib/types";
import { modifierClient, supprimerClient } from "../actions";

export default async function PageClient(props: PageProps<"/clients/[id]">) {
  const { id } = await props.params;
  const { supabase, entreprise } = await contexte();
  const { data } = await supabase.from("clients").select("*").eq("id", id).eq("entreprise_id", entreprise.id).maybeSingle();
  if (!data) notFound();
  const c = data as Client;

  return (
    <div className="space-y-4">
      <h1 className="titre">{c.nom} <span className="text-sm text-discret">{c.code}</span></h1>
      <FormulaireAction action={modifierClient.bind(null, c.id)} className="carte">
        <ChampsClient c={c} />
      </FormulaireAction>
      <FormulaireAction
        action={supprimerClient.bind(null, c.id)}
        libelle="Supprimer le client"
        variante="danger"
        confirmation="Supprimer ce client ?"
      >
        {null}
      </FormulaireAction>
    </div>
  );
}
