"use server";

import { executer } from "@/lib/action";
import { contexteEcriture, nombre, texte } from "@/lib/auth";
import type { EtatAction } from "@/lib/types";

const TAUX = [0, 2.1, 5.5, 10, 20];

function donnees(fd: FormData) {
  const designation = texte(fd, "designation");
  if (!designation) throw new Error("Désignation requise");
  const taux = nombre(fd, "taux_tva");
  if (!TAUX.includes(taux)) throw new Error("Taux de TVA invalide");
  const prix = nombre(fd, "prix_unitaire_ht");
  if (prix < 0) throw new Error("Prix positif requis");
  return { designation, cle: designation.toLowerCase().slice(0, 200), unite: texte(fd, "unite", 20), prix_unitaire_ht: prix, taux_tva: taux };
}

export async function ajouterArticle(_: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { error } = await supabase.from("articles").upsert({ ...donnees(fd), entreprise_id: entreprise.id }, { onConflict: "entreprise_id,cle" });
    if (error) throw new Error(error.message);
    return { ok: "Prestation enregistrée" };
  });
}

export async function modifierArticle(id: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { error } = await supabase.from("articles").update(donnees(fd)).eq("id", id).eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.code === "23505" ? "Une prestation porte déjà ce nom" : error.message);
  });
}

export async function supprimerArticle(id: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { error } = await supabase.from("articles").delete().eq("id", id).eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.message);
  });
}
