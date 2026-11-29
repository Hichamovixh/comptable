"use server";

import { executer } from "@/lib/action";
import { contexteEcriture, dateOuNull } from "@/lib/auth";
import { estimerIS } from "@/lib/calc";
import { compteDeResultat, type Solde } from "@/lib/etats";
import type { EtatAction } from "@/lib/types";

export async function constaterIS(debut: string, fin: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    if (entreprise.regime_fiscal !== "is") throw new Error("Entreprise à l'impôt sur le revenu : pas d'IS à constater");
    const fd = new FormData();
    fd.set("d", debut);
    fd.set("f", fin);
    if (!dateOuNull(fd, "d") || !dateOuNull(fd, "f")) throw new Error("Période invalide");
    const { data, error } = await supabase.rpc("soldes", { p_entreprise: entreprise.id, p_debut: debut, p_fin: fin });
    if (error) throw new Error(error.message);
    const soldes = (data ?? []) as Solde[];
    if (soldes.some((s) => s.compte_num.startsWith("695") && Number(s.debit) !== Number(s.credit))) {
      throw new Error("L'IS de cet exercice est déjà comptabilisé");
    }
    const r = compteDeResultat(soldes);
    const is = estimerIS(r.resultat);
    if (is <= 0) throw new Error("Résultat nul ou négatif : pas d'IS à constater");
    const { error: e2 } = await supabase.from("ecritures_od").insert({
      entreprise_id: entreprise.id,
      date_ecriture: fin,
      journal: "OD",
      libelle: `Impôt sur les sociétés de l'exercice (estimation taux PME)`,
      compte_debit: "695000",
      compte_credit: "444000",
      montant: is,
      piece_ref: `IS-${fin.slice(0, 4)}`,
    });
    if (e2) throw new Error(e2.message);
    return { ok: `IS de ${is.toFixed(2)} € comptabilisé au ${fin}` };
  });
}
