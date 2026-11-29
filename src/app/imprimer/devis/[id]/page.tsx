import { notFound } from "next/navigation";
import { DocumentImprimable } from "@/components/DocumentImprimable";
import { contexte } from "@/lib/auth";
import { ajouterJours, dateFr } from "@/lib/format";
import type { Client, Devis } from "@/lib/types";

export default async function ImprimerDevis(props: PageProps<"/imprimer/devis/[id]">) {
  const { id } = await props.params;
  const { supabase, entreprise } = await contexte();
  const { data } = await supabase.from("devis").select("*, clients(*)").eq("id", id).eq("entreprise_id", entreprise.id).maybeSingle();
  if (!data) notFound();
  const d = data as Devis & { clients: Client };
  const mentions = [
    `Devis valable ${d.validite_jours} jours, jusqu'au ${dateFr(ajouterJours(d.date_devis, d.validite_jours))}.`,
    "Devis gratuit.",
  ];
  if (entreprise.regime_tva === "franchise") mentions.push("TVA non applicable, art. 293 B du CGI.");

  return (
    <DocumentImprimable
      titre="Devis"
      numero={d.numero}
      emetteur={entreprise}
      client={d.clients}
      date={d.date_devis}
      infos={[]}
      objet={d.objet}
      lignes={d.lignes}
      ventilation={d.ventilation_tva}
      total_ht={d.total_ht}
      total_tva={d.total_tva}
      total_ttc={d.total_ttc}
      notes={d.notes}
      mentions={mentions}
      signature
    />
  );
}
