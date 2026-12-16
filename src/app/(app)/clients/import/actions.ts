"use server";

import { executer } from "@/lib/action";
import { contexteEcriture } from "@/lib/auth";
import { codePays } from "@/lib/facturx/cii";
import { analyserClients, CHAMPS_CLIENTS } from "@/lib/import/clients";
import { lignesImportables } from "@/lib/import/csv";
import { lireEnvoi, resumeImport } from "@/lib/import/serveur";
import { regimeSuggere } from "@/lib/tva-internationale";
import type { EtatAction } from "@/lib/types";

export async function importerClients(_: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { fichier, correspondance } = await lireEnvoi(fd, CHAMPS_CLIENTS);
    const { data: existants, error: e1 } = await supabase.from("clients").select("nom, siren").eq("entreprise_id", entreprise.id);
    if (e1) throw new Error(e1.message);
    const analyse = analyserClients(fichier.lignes, correspondance, (existants ?? []) as { nom: string; siren: string }[]);
    const retenues = lignesImportables(analyse);
    if (retenues.length === 0) throw new Error("Aucune ligne importable : corrigez les erreurs signalées dans l'aperçu");
    const lignes = retenues.map((l) => ({
      ligne: l.ligne,
      ...l.valeurs,
      regime_tva: regimeSuggere(codePays(l.valeurs.pays), l.valeurs.est_professionnel),
    }));
    const { data, error } = await supabase.rpc("importer_clients", {
      p_entreprise: entreprise.id,
      p_lignes: lignes,
      p_mettre_a_jour: fd.get("doublons") === "mettre_a_jour",
    });
    if (error) throw new Error(error.message);
    return { ok: resumeImport(data, "client", analyse.filter((l) => l.erreurs.length > 0).length) };
  });
}
