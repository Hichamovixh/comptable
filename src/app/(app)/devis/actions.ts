"use server";

import { redirect } from "next/navigation";
import { executer } from "@/lib/action";
import { contexteEcriture, dateOuNull, nombre, texte } from "@/lib/auth";
import { parserLignes } from "@/lib/calc";
import type { EtatAction, StatutDevis } from "@/lib/types";

const STATUTS: StatutDevis[] = ["brouillon", "envoye", "accepte", "refuse"];

function donneesDevis(fd: FormData) {
  const client_id = texte(fd, "client_id");
  if (!client_id) throw new Error("Client requis");
  const statut = (texte(fd, "statut") || "brouillon") as StatutDevis;
  if (!STATUTS.includes(statut)) throw new Error("Statut invalide");
  return {
    client_id,
    date_devis: dateOuNull(fd, "date_devis") ?? new Date().toISOString().slice(0, 10),
    validite_jours: Math.round(nombre(fd, "validite_jours")),
    objet: texte(fd, "objet"),
    notes: texte(fd, "notes", 2000),
    statut,
    lignes: parserLignes(fd.get("lignes")),
  };
}

export async function creerDevis(_: EtatAction, fd: FormData): Promise<EtatAction> {
  let id = "";
  const res = await executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { data, error } = await supabase.from("devis").insert({ ...donneesDevis(fd), entreprise_id: entreprise.id }).select("id").single();
    if (error) throw new Error(error.message);
    id = (data as { id: string }).id;
  });
  if (res.erreur) return res;
  redirect(`/devis/${id}`);
}

export async function modifierDevis(id: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { error } = await supabase
      .from("devis")
      .update({ ...donneesDevis(fd), updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("entreprise_id", entreprise.id)
      .is("facture_id", null);
    if (error) throw new Error(error.message);
  });
}

export async function convertirDevis(id: string): Promise<EtatAction> {
  let factureId = "";
  const res = await executer(async () => {
    const { supabase } = await contexteEcriture();
    const { data, error } = await supabase.rpc("convertir_devis", { p_devis_id: id });
    if (error) throw new Error(error.message);
    factureId = String(data);
  });
  if (res.erreur) return res;
  redirect(`/factures/${factureId}`);
}

export async function supprimerDevis(id: string): Promise<EtatAction> {
  const res = await executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { error } = await supabase.from("devis").delete().eq("id", id).eq("entreprise_id", entreprise.id).is("facture_id", null);
    if (error) throw new Error(error.message);
  });
  if (res.erreur) return res;
  redirect("/devis");
}
