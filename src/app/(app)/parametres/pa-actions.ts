"use server";

import { executer } from "@/lib/action";
import { contexte, texte } from "@/lib/auth";
import { fournisseurPA } from "@/lib/pa";
import type { EtatAction } from "@/lib/types";

/** Paramètres de la facture électronique (administrateurs). */
export async function enregistrerParametresPA(_: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise, estAdmin } = await contexte();
    if (!estAdmin) throw new Error("Réservé aux administrateurs");
    const active = fd.get("active") === "on";
    const adresse = texte(fd, "adresse_electronique", 100).replace(/\s/g, "") || entreprise.siren;
    if (!/^[A-Za-z0-9._:@+-]*$/.test(adresse)) throw new Error("Adresse électronique : lettres, chiffres et . _ : @ + - uniquement");
    if (active && !/^\d{9}$/.test(entreprise.siren)) throw new Error("Renseignez d'abord le SIREN de l'entreprise");
    const { error } = await supabase
      .from("pa_parametres")
      .upsert({ entreprise_id: entreprise.id, active, adresse_electronique: adresse }, { onConflict: "entreprise_id" });
    if (error) throw new Error(error.message);
    return { ok: active ? "Facture électronique activée" : "Facture électronique désactivée" };
  });
}

/** Vérifie la présence de l'entreprise dans l'annuaire de la facture électronique. */
export async function verifierAnnuairePA(): Promise<EtatAction> {
  return executer(async () => {
    const { entreprise } = await contexte();
    if (!/^\d{9}$/.test(entreprise.siren)) throw new Error("SIREN de l'entreprise absent");
    const d = await fournisseurPA().rechercherDestinataire(entreprise.siren);
    if (!d) return { erreur: `SIREN ${entreprise.siren} absent de l'annuaire : faites-vous raccorder par la plateforme agréée choisie` };
    return { ok: `Présente dans l'annuaire : adresse ${d.adresse}${d.plateforme ? ` (${d.plateforme})` : ""}` };
  });
}
