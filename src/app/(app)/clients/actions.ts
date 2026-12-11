"use server";

import { redirect } from "next/navigation";
import { executer } from "@/lib/action";
import { contexteEcriture, texte } from "@/lib/auth";
import { codePays } from "@/lib/facturx/cii";
import { regimeSuggere, type RegimeClient } from "@/lib/tva-internationale";
import type { EtatAction } from "@/lib/types";

function donneesClient(fd: FormData) {
  const nom = texte(fd, "nom");
  if (!nom) throw new Error("Nom requis");
  const siren = texte(fd, "siren").replace(/\s/g, "");
  if (siren && !/^\d{9}$/.test(siren)) throw new Error("SIREN : 9 chiffres ou vide");
  const pays = texte(fd, "pays") || "France";
  const professionnel = fd.get("est_professionnel") === "on";
  const choix = texte(fd, "regime_tva") as RegimeClient | "";
  const regime_tva: RegimeClient = ["france", "ue_services", "ue_biens", "hors_ue"].includes(choix) ? (choix as RegimeClient) : regimeSuggere(codePays(pays), professionnel);
  return {
    nom,
    regime_tva,
    est_professionnel: professionnel,
    siren,
    tva_intra: texte(fd, "tva_intra").replace(/\s/g, "").toUpperCase(),
    adresse: texte(fd, "adresse"),
    code_postal: texte(fd, "code_postal"),
    ville: texte(fd, "ville"),
    pays,
    email: texte(fd, "email"),
    telephone: texte(fd, "telephone"),
  };
}

export async function creerClient(_: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { error } = await supabase.from("clients").insert({ ...donneesClient(fd), entreprise_id: entreprise.id });
    if (error) throw new Error(error.message);
    return { ok: "Client ajouté" };
  });
}

export async function modifierClient(id: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { error } = await supabase.from("clients").update(donneesClient(fd)).eq("id", id).eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.message);
  });
}

export async function supprimerClient(id: string): Promise<EtatAction> {
  const res = await executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { error } = await supabase.from("clients").delete().eq("id", id).eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.code === "23503" ? "Client lié à des devis ou factures : suppression impossible" : error.message);
  });
  if (res.erreur) return res;
  redirect("/clients");
}
