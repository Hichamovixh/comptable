"use server";

import { executer } from "@/lib/action";
import { contexteEcriture, dateOuNull, nombre, texte } from "@/lib/auth";
import { aujourdhui } from "@/lib/format";
import type { EtatAction } from "@/lib/types";

export async function creerOD(_: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const journal = texte(fd, "journal") || "OD";
    if (!["OD", "BQ", "AN"].includes(journal)) throw new Error("Journal invalide");
    const debit = texte(fd, "compte_debit", 10);
    const credit = texte(fd, "compte_credit", 10);
    if (debit === credit) throw new Error("Comptes débit et crédit identiques");
    const montant = nombre(fd, "montant");
    if (montant <= 0) throw new Error("Montant positif requis");
    const { error } = await supabase.from("ecritures_od").insert({
      entreprise_id: entreprise.id,
      journal,
      date_ecriture: dateOuNull(fd, "date_ecriture") ?? aujourdhui(),
      libelle: texte(fd, "libelle"),
      compte_debit: debit,
      compte_credit: credit,
      montant,
      piece_ref: texte(fd, "piece_ref", 40),
    });
    if (error) throw new Error(error.message);
    return { ok: "Écriture enregistrée" };
  });
}

export async function supprimerOD(id: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { error } = await supabase.from("ecritures_od").delete().eq("id", id).eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.message);
  });
}
