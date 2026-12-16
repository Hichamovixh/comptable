"use server";

import { executer } from "@/lib/action";
import { contexteEcriture } from "@/lib/auth";
import { fournisseurPA } from "@/lib/pa";
import { synchroniserTransmission, transmettreFacture } from "@/lib/pa/transmission";
import type { EtatAction } from "@/lib/types";

/** Transmet une facture émise à la plateforme agréée (ou retente un dépôt en échec technique). */
export async function transmettreFacturePA(factureId: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const message = await transmettreFacture(supabase, fournisseurPA(), entreprise.id, factureId);
    return { ok: message };
  });
}

/** Interroge la plateforme pour une transmission (sans attendre la tâche quotidienne). */
export async function actualiserStatutPA(transmissionId: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const n = await synchroniserTransmission(supabase, fournisseurPA(), entreprise.id, transmissionId);
    return { ok: n > 0 ? `${n} nouveau(x) statut(s)` : "Statut à jour" };
  });
}
