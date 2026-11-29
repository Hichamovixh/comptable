"use server";

import { executer } from "@/lib/action";
import { contexteEcriture, dateOuNull, nombre, texte } from "@/lib/auth";
import { arrondi2 } from "@/lib/format";
import type { EtatAction } from "@/lib/types";

const TYPES_OK = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic"];
const TAILLE_MAX = 10 * 1024 * 1024;

export async function creerDepense(_: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const fournisseur = texte(fd, "fournisseur", 200);
    if (!fournisseur) throw new Error("Fournisseur requis");
    const compte = texte(fd, "compte", 10);
    const saisieTtc = fd.get("saisie") === "ttc";
    const taux = nombre(fd, "taux_tva");
    if (![0, 2.1, 5.5, 10, 20].includes(taux)) throw new Error("Taux de TVA invalide");
    const montant = nombre(fd, "montant");
    if (montant <= 0) throw new Error("Montant positif requis");
    const ht = saisieTtc ? arrondi2(montant / (1 + taux / 100)) : arrondi2(montant);
    const tva = saisieTtc ? arrondi2(montant - ht) : arrondi2((ht * taux) / 100);

    let justificatif_path: string | null = null;
    const fichier = fd.get("justificatif");
    if (fichier instanceof File && fichier.size > 0) {
      if (fichier.size > TAILLE_MAX) throw new Error("Justificatif : 10 Mo maximum");
      if (!TYPES_OK.includes(fichier.type)) throw new Error("Justificatif : PDF ou image uniquement");
      const ext = (fichier.name.split(".").pop() ?? "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
      justificatif_path = `${entreprise.id}/${new Date().getFullYear()}/${crypto.randomUUID()}.${ext}`;
      const { error: errUp } = await supabase.storage.from("justificatifs").upload(justificatif_path, fichier, {
        contentType: fichier.type,
        upsert: false,
      });
      if (errUp) throw new Error(`Envoi du justificatif : ${errUp.message}`);
    }

    const { error } = await supabase.from("depenses").insert({
      entreprise_id: entreprise.id,
      date_depense: dateOuNull(fd, "date_depense") ?? new Date().toISOString().slice(0, 10),
      fournisseur,
      libelle: texte(fd, "libelle"),
      compte,
      montant_ht: ht,
      montant_tva: entreprise.regime_tva === "franchise" ? 0 : tva,
      date_paiement: fd.get("payee") === "on" ? dateOuNull(fd, "date_paiement") ?? dateOuNull(fd, "date_depense") : null,
      justificatif_path,
    });
    if (error) {
      if (justificatif_path) await supabase.storage.from("justificatifs").remove([justificatif_path]);
      throw new Error(error.message);
    }
    return { ok: "Dépense enregistrée" };
  });
}

export async function marquerDepensePayee(id: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { error } = await supabase
      .from("depenses")
      .update({ date_paiement: new Date().toISOString().slice(0, 10) })
      .eq("id", id)
      .eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.message);
  });
}

export async function supprimerDepense(id: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { data, error } = await supabase
      .from("depenses")
      .delete()
      .eq("id", id)
      .eq("entreprise_id", entreprise.id)
      .select("justificatif_path")
      .maybeSingle();
    if (error) throw new Error(error.message);
    const chemin = (data as { justificatif_path: string | null } | null)?.justificatif_path;
    if (chemin) await supabase.storage.from("justificatifs").remove([chemin]);
  });
}
