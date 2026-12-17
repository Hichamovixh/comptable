import { notFound } from "next/navigation";
import { DocumentImprimable } from "@/components/DocumentImprimable";
import { contexte } from "@/lib/auth";
import { habillageApplication, lireIdentite } from "@/lib/identite-serveur";
import { mentionsDevis } from "@/lib/mentions";
import type { Client, Devis } from "@/lib/types";

export default async function ImprimerDevis(props: PageProps<"/imprimer/devis/[id]">) {
  const { id } = await props.params;
  const { supabase, entreprise } = await contexte();
  const { data } = await supabase.from("devis").select("*, clients(*)").eq("id", id).eq("entreprise_id", entreprise.id).maybeSingle();
  if (!data) notFound();
  const d = data as Devis & { clients: Client };
  const mentions = mentionsDevis(d, entreprise);
  const habillage = habillageApplication(await lireIdentite(supabase, entreprise.id));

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
      intro={d.texte_intro}
      conclusion={d.texte_conclusion}
      habillage={habillage}
      mentions={mentions}
      signature
    />
  );
}
