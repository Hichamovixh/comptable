"use server";

import { executer } from "@/lib/action";
import { contexteEcriture, dateOuNull, nombre, texte } from "@/lib/auth";
import { arrondi2, aujourdhui } from "@/lib/format";
import { cheminJustificatif, TAILLE_MAX_JUSTIFICATIF as TAILLE_MAX, verifierJustificatif } from "@/lib/justificatifs";
import { lectureConfiguree, lireJustificatif, TYPES_LISIBLES, type LectureJustificatif } from "@/lib/lecture-justificatif";
import type { EtatAction } from "@/lib/types";
import { consommerUsage } from "@/lib/usage";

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
      const ext = verifierJustificatif(fichier);
      justificatif_path = cheminJustificatif(entreprise.id, ext, new Date().getFullYear());
      const { error: errUp } = await supabase.storage.from("justificatifs").upload(justificatif_path, fichier, {
        contentType: fichier.type,
        upsert: false,
      });
      if (errUp) throw new Error(`Envoi du justificatif : ${errUp.message}`);
    }

    const payee = fd.get("payee") === "on";
    // Compte de paiement choisi (plusieurs comptes), sinon compte par défaut (attribué par la base)
    const compteBancaire = payee ? texte(fd, "compte_bancaire_id", 36) : "";
    const { error } = await supabase.from("depenses").insert({
      ...(compteBancaire ? { compte_bancaire_id: compteBancaire } : {}),
      entreprise_id: entreprise.id,
      date_depense: dateOuNull(fd, "date_depense") ?? aujourdhui(),
      fournisseur,
      libelle: texte(fd, "libelle"),
      compte,
      montant_ht: ht,
      montant_tva: tva,
      date_paiement: payee ? dateOuNull(fd, "date_paiement") ?? dateOuNull(fd, "date_depense") : null,
      justificatif_path,
    });
    if (error) {
      if (justificatif_path) await supabase.storage.from("justificatifs").remove([justificatif_path]);
      throw new Error(error.message);
    }
    return { ok: "Dépense enregistrée" };
  });
}

/**
 * Justificatif joint après coup à une dépense qui n'en a pas (y compris sur une période clôturée :
 * le verrou de période l'autorise ; un justificatif existant n'est jamais remplacé ici).
 */
export async function joindreJustificatif(id: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const fichier = fd.get("justificatif");
    if (!(fichier instanceof File) || fichier.size === 0) throw new Error("Choisissez un fichier (PDF ou photo)");
    const ext = verifierJustificatif(fichier);

    const { data: dep, error: errLecture } = await supabase
      .from("depenses")
      .select("id, justificatif_path")
      .eq("id", id)
      .eq("entreprise_id", entreprise.id)
      .maybeSingle();
    if (errLecture) throw new Error(errLecture.message);
    if (!dep) throw new Error("Dépense introuvable");
    if ((dep as { justificatif_path: string | null }).justificatif_path) throw new Error("Cette dépense a déjà un justificatif");

    const chemin = cheminJustificatif(entreprise.id, ext, new Date().getFullYear());
    const { error: errUp } = await supabase.storage.from("justificatifs").upload(chemin, fichier, { contentType: fichier.type, upsert: false });
    if (errUp) throw new Error(`Envoi du justificatif : ${errUp.message}`);

    // Condition « sans justificatif » dans la mise à jour : deux envois simultanés ne se remplacent pas
    const { data: maj, error } = await supabase
      .from("depenses")
      .update({ justificatif_path: chemin })
      .eq("id", id)
      .eq("entreprise_id", entreprise.id)
      .is("justificatif_path", null)
      .select("id");
    if (error || !maj?.length) {
      await supabase.storage.from("justificatifs").remove([chemin]);
      throw new Error(error ? error.message : "Cette dépense a déjà un justificatif");
    }
    return { ok: "Justificatif joint" };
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
