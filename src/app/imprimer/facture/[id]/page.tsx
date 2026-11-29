import { notFound } from "next/navigation";
import { DocumentImprimable } from "@/components/DocumentImprimable";
import { contexte } from "@/lib/auth";
import { dateFr } from "@/lib/format";
import type { Client, Entreprise, Facture } from "@/lib/types";

const NATURE: Record<string, string> = {
  services: "Prestation de services",
  biens: "Livraison de biens",
  mixte: "Livraison de biens et prestation de services",
};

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
  const emetteur: Entreprise = f.statut === "emise" && f.societe_snapshot ? { ...entreprise, ...f.societe_snapshot } : entreprise;
  const client: Client = f.statut === "emise" && f.client_snapshot ? f.client_snapshot : f.clients;
  const franchise = emetteur.regime_tva === "franchise";
  const avoir = f.type === "avoir";

  const infos: [string, string][] = [];
  if (!avoir && f.date_echeance) infos.push(["Échéance", dateFr(f.date_echeance)]);
  infos.push(["Opération", NATURE[f.nature]]);
  infos.push(["Date de la prestation", f.date_prestation || dateFr(f.date_emission)]);
  if (avoir && f.origine) infos.push(["Facture d'origine", `${f.origine.numero} du ${dateFr(f.origine.date_emission)}`]);

  const mentions: string[] = [];
  if (franchise) mentions.push("TVA non applicable, art. 293 B du CGI.");
  else if (emetteur.tva_sur_debits) mentions.push("Option pour le paiement de la TVA d'après les débits.");
  if (!avoir) {
    mentions.push(
      `Paiement à ${emetteur.delai_paiement_jours} jours. Pas d'escompte pour paiement anticipé.`,
      `En cas de retard de paiement : pénalités au taux de ${emetteur.taux_penalites}` +
        (client.est_professionnel ? ", et indemnité forfaitaire pour frais de recouvrement de 40 € (art. L441-10 et D441-5 du Code de commerce)." : "."),
    );
  }

  return (
    <DocumentImprimable
      titre={avoir ? "Avoir" : "Facture"}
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
      mentions={mentions}
    />
  );
}
