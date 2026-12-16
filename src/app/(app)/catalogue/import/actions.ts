"use server";

import { executer } from "@/lib/action";
import { contexteEcriture } from "@/lib/auth";
import { analyserArticles, CHAMPS_CATALOGUE } from "@/lib/import/catalogue";
import { lignesImportables } from "@/lib/import/csv";
import { lireEnvoi, resumeImport } from "@/lib/import/serveur";
import type { EtatAction } from "@/lib/types";

export async function importerCatalogue(_: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { fichier, correspondance } = await lireEnvoi(fd, CHAMPS_CATALOGUE);
    const { data: existants, error: e1 } = await supabase.from("articles").select("cle").eq("entreprise_id", entreprise.id);
    if (e1) throw new Error(e1.message);
    const analyse = analyserArticles(
      fichier.lignes,
      correspondance,
      ((existants ?? []) as { cle: string }[]).map((a) => a.cle),
      entreprise.regime_tva === "franchise",
    );
    const retenues = lignesImportables(analyse);
    if (retenues.length === 0) throw new Error("Aucune ligne importable : corrigez les erreurs signalées dans l'aperçu");
    const { data, error } = await supabase.rpc("importer_articles", {
      p_entreprise: entreprise.id,
      p_lignes: retenues.map((l) => ({ ligne: l.ligne, ...l.valeurs })),
      p_mettre_a_jour: fd.get("doublons") === "mettre_a_jour",
    });
    if (error) throw new Error(error.message);
    return { ok: resumeImport(data, "prestation", analyse.filter((l) => l.erreurs.length > 0).length) };
  });
}
