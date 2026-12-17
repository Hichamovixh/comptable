import { notFound } from "next/navigation";
import { DocumentImprimable } from "@/components/DocumentImprimable";
import { contexte } from "@/lib/auth";
import { habillageApplication, lireIdentite } from "@/lib/identite-serveur";
import { mentionsFacture, partiesFacture } from "@/lib/mentions";
import type { Client, Facture } from "@/lib/types";

export default async function ImprimerFacture(props: PageProps<"/imprimer/facture/[id]">) {
  const { id } = await props.params;
  const { supabase, entreprise } = await contexte();
  const { data } = await supabase
    .from("factures")
    .select("*, clients(*), origine:facture_origine_id(numero, date_emission)")
    .eq("id", id)
    .eq("entreprise_id", entreprise.id)
    .maybeSingle();
  if (!data) notFound();
  const f = data as Facture & { clients: Client; origine: { numero: string; date_emission: string } | null };

  // Document émis : on imprime les données figées à l'émission.
  const parties = partiesFacture(f, entreprise, f.clients);
  const { client } = parties;
  let { emetteur } = parties;
  // Brouillon : aperçu avec l'IBAN du compte de règlement choisi (figé dans le document à l'émission)
  if (f.statut === "brouillon") {
    const { data: choix } = await supabase.from("factures_compte_bancaire").select("compte_bancaire_id").eq("facture_id", f.id).maybeSingle();
    const compteId = (choix as { compte_bancaire_id: string } | null)?.compte_bancaire_id;
    if (compteId) {
      const { data: cb } = await supabase.from("comptes_bancaires").select("iban, bic").eq("id", compteId).eq("entreprise_id", entreprise.id).maybeSingle();
      const coord = cb as { iban: string; bic: string } | null;
      if (coord) emetteur = { ...emetteur, iban: coord.iban, bic: coord.bic };
    }
  }
  const { infos, mentions } = mentionsFacture(f, emetteur, client, f.origine);
  const avoir = f.type === "avoir";
  const habillage = habillageApplication(await lireIdentite(supabase, entreprise.id));

  return (
    <DocumentImprimable
      titre={avoir ? "Avoir" : f.est_acompte ? "Facture d'acompte" : "Facture"}
      numero={f.numero ?? "BROUILLON"}
      filigrane={f.statut === "brouillon" ? "BROUILLON — document sans valeur, non numéroté" : undefined}
      emetteur={emetteur}
      client={client}
      date={f.date_emission}
      infos={infos}
      objet={f.objet}
      lignes={f.lignes}
      ventilation={f.ventilation_tva}
      total_ht={f.total_ht}
      total_tva={f.total_tva}
      total_ttc={f.total_ttc}
      notes={f.notes}
      intro={f.texte_intro}
      conclusion={f.texte_conclusion}
      habillage={habillage}
      mentions={mentions}
      referenceVirement={f.statut === "emise" && !avoir && f.numero ? f.numero : undefined}
    />
  );
}
