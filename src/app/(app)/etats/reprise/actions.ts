"use server";

import { executer } from "@/lib/action";
import { contexteEcriture, dateOuNull } from "@/lib/auth";
import { eur } from "@/lib/format";
import { analyserBalance, CHAMPS_BALANCE, synthetiserBalance, verifierCorrespondanceBalance } from "@/lib/import/balance";
import { lireEnvoi } from "@/lib/import/serveur";
import type { EtatAction } from "@/lib/types";

export async function importerBalance(_: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise, estAdmin } = await contexteEcriture();
    if (!estAdmin) throw new Error("Reprise de balance réservée aux administrateurs");
    const date = dateOuNull(fd, "date_reprise");
    if (!date) throw new Error("Date de reprise invalide");
    const { fichier, correspondance } = await lireEnvoi(fd, CHAMPS_BALANCE);
    const probleme = verifierCorrespondanceBalance(correspondance);
    if (probleme) throw new Error(probleme);
    const analyse = analyserBalance(fichier.lignes, correspondance);
    const synthese = synthetiserBalance(analyse);
    // Une balance se reprend entière ou pas du tout
    if (synthese.lignesEnErreur > 0) throw new Error(`${synthese.lignesEnErreur} ligne(s) en erreur : corrigez le fichier avant la reprise`);
    if (synthese.ecart !== 0) throw new Error(`Balance déséquilibrée : écart de ${eur(synthese.ecart)} entre débit et crédit`);
    const lignes = analyse.flatMap((l) => (l.valeurs ? [{ ligne: l.ligne, compte: l.valeurs.compte, debit: l.valeurs.debit, credit: l.valeurs.credit }] : []));
    const { data, error } = await supabase.rpc("importer_balance_ouverture", {
      p_entreprise: entreprise.id,
      p_date: date,
      p_lignes: lignes,
      p_remplacer: fd.get("remplacer") === "on",
    });
    if (error) throw new Error(error.message);
    const r = (data ?? {}) as { ecritures?: number; comptes?: number; comptes_crees?: number };
    return {
      ok: `Balance reprise : ${r.comptes ?? 0} compte(s), ${r.ecritures ?? 0} écriture(s) d'à-nouveaux` +
        (r.comptes_crees ? `, ${r.comptes_crees} compte(s) ajouté(s) au plan` : ""),
    };
  });
}

export async function annulerReprise(): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise, estAdmin } = await contexteEcriture();
    if (!estAdmin) throw new Error("Reprise de balance réservée aux administrateurs");
    const { data, error } = await supabase.rpc("annuler_reprise_balance", { p_entreprise: entreprise.id });
    if (error) throw new Error(error.message);
    return { ok: `${Number(data ?? 0)} écriture(s) de reprise supprimée(s)` };
  });
}
