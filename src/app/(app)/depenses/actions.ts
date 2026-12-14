"use server";

import { executer } from "@/lib/action";
import { contexteEcriture, dateOuNull, nombre, texte } from "@/lib/auth";
import { arrondi2, aujourdhui } from "@/lib/format";
import { lectureConfiguree, lireJustificatif, TYPES_LISIBLES, type LectureJustificatif } from "@/lib/lecture-justificatif";
import type { EtatAction } from "@/lib/types";
import { consommerUsage } from "@/lib/usage";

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
    let ht = saisieTtc ? arrondi2(montant / (1 + taux / 100)) : arrondi2(montant);
    let tva = saisieTtc ? arrondi2(montant - ht) : arrondi2((ht * taux) / 100);
    // Montants exacts lus sur le justificatif (tickets à plusieurs taux) : prioritaires s'ils sont cohérents avec le total saisi
    const htExact = Number(texte(fd, "ht_exact", 20));
    const tvaExact = Number(texte(fd, "tva_exact", 20));
    if (texte(fd, "ht_exact", 20) && Number.isFinite(htExact) && Number.isFinite(tvaExact) && htExact >= 0 && tvaExact >= 0
        && Math.abs((saisieTtc ? htExact + tvaExact : htExact) - montant) < 0.02) {
      ht = arrondi2(htExact);
      tva = arrondi2(tvaExact);
    }
    if (entreprise.regime_tva === "franchise") {
      // TVA non récupérable : elle fait partie de la charge
      ht = arrondi2(ht + tva);
      tva = 0;
    }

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
      date_depense: dateOuNull(fd, "date_depense") ?? aujourdhui(),
      fournisseur,
      libelle: texte(fd, "libelle"),
      compte,
      montant_ht: ht,
      montant_tva: tva,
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
    // Une dépense déjà payée (ex. rapprochée d'un débit bancaire) garde sa date de paiement
    const { data, error } = await supabase
      .from("depenses")
      .update({ date_paiement: aujourdhui() })
      .eq("id", id)
      .eq("entreprise_id", entreprise.id)
      .is("date_paiement", null)
      .select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("Dépense déjà payée (ou introuvable) : sa date de paiement est conservée");
    return { ok: "Dépense marquée payée" };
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
    if (error) {
      throw new Error(error.code === "23503" ? "Cette dépense est une immobilisation déjà amortie : annulez d'abord ses dotations (Immobilisations)" : error.message);
    }
    const chemin = (data as { justificatif_path: string | null } | null)?.justificatif_path;
    if (chemin) await supabase.storage.from("justificatifs").remove([chemin]);
  });
}

export type ResultatLecture = { ok: true; lecture: LectureJustificatif } | { ok: false; erreur: string };

/** Lecture automatique d'un justificatif : propose les valeurs, n'enregistre rien. */
export async function analyserJustificatif(fd: FormData): Promise<ResultatLecture> {
  try {
    if (!lectureConfiguree()) return { ok: false, erreur: "Lecture automatique non activée" };
    const { supabase, entreprise } = await contexteEcriture();
    const fichier = fd.get("justificatif");
    if (!(fichier instanceof File) || fichier.size === 0) return { ok: false, erreur: "Aucun fichier" };
    if (fichier.size > TAILLE_MAX) return { ok: false, erreur: "Fichier trop volumineux (10 Mo maximum)" };
    const type = TYPES_LISIBLES.find((t) => t === fichier.type);
    if (!type) return { ok: false, erreur: "Format non lu automatiquement (PDF, JPEG, PNG, WebP) : saisissez à la main" };
    const { data } = await supabase.from("plan_comptes").select("numero, libelle").eq("usage_depense", true).order("numero");
    const comptes = (data ?? []) as { numero: string; libelle: string }[];
    await consommerUsage(supabase, entreprise.id, "lecture_justificatif");
    const lecture = await lireJustificatif(Buffer.from(await fichier.arrayBuffer()), type, comptes);
    return { ok: true, lecture };
  } catch (e) {
    return { ok: false, erreur: e instanceof Error ? e.message : "Lecture impossible" };
  }
}
