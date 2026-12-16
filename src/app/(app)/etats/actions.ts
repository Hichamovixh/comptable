"use server";

import { executer } from "@/lib/action";
import { contexteEcriture, dateOuNull, nombre } from "@/lib/auth";
import { estimerIS } from "@/lib/calc";
import { compteDeResultat, type Solde } from "@/lib/etats";
import { dateFr, eur } from "@/lib/format";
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
    return { ok: `Impôt sur les sociétés de ${eur(is)} comptabilisé au ${dateFr(fin)}` };
  });
}

export async function cloturerExercice(debut: string, fin: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { data, error } = await supabase.rpc("cloturer_exercice", { p_entreprise: entreprise.id, p_debut: debut, p_fin: fin });
    if (error) throw new Error(error.message);
    return { ok: `Exercice clôturé — résultat ${Number(data).toFixed(2)} €` };
  });
}

export async function rouvrirExercice(): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { error } = await supabase.rpc("rouvrir_exercice", { p_entreprise: entreprise.id });
    if (error) throw new Error(error.message);
    return { ok: "Exercice rouvert : ses opérations sont de nouveau modifiables" };
  });
}

export async function affecterResultat(cloture: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase } = await contexteEcriture();
    const date = dateOuNull(fd, "date_decision");
    if (!date) throw new Error("Date de la décision requise");
    const { error } = await supabase.rpc("affecter_resultat", {
      p_cloture: cloture,
      p_date: date,
      p_reserve_legale: nombre(fd, "reserve_legale"),
      p_dividendes: nombre(fd, "dividendes"),
      p_report: nombre(fd, "report"),
    });
    if (error) throw new Error(error.message);
    return { ok: "Affectation enregistrée" };
  });
}

export async function annulerAffectation(cloture: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase } = await contexteEcriture();
    const { error } = await supabase.rpc("annuler_affectation", { p_cloture: cloture });
    if (error) throw new Error(error.message);
    return { ok: "Affectation du résultat annulée" };
  });
}
