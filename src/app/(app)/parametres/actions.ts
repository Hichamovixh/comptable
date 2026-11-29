"use server";

import { executer } from "@/lib/action";
import { contexte, dateOuNull, nombre, texte } from "@/lib/auth";
import type { EtatAction, RegimeTva } from "@/lib/types";

const REGIMES: RegimeTva[] = ["franchise", "reel_simplifie", "reel_normal"];

export async function enregistrerSociete(_: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise, estAdmin } = await contexte();
    if (!estAdmin) throw new Error("Réservé aux administrateurs");
    const siren = texte(fd, "siren").replace(/\s/g, "");
    if (!/^\d{9}$/.test(siren)) throw new Error("SIREN : 9 chiffres");
    const regime = texte(fd, "regime_tva") as RegimeTva;
    if (!REGIMES.includes(regime)) throw new Error("Régime de TVA invalide");
    const debut = dateOuNull(fd, "debut_exercice");
    const fin = dateOuNull(fd, "fin_exercice");
    if (!debut || !fin || fin <= debut) throw new Error("Dates d'exercice invalides");

    const { error } = await supabase.from("entreprises").update({
      raison_sociale: texte(fd, "raison_sociale"),
      forme_juridique: texte(fd, "forme_juridique") || "SASU",
      capital: nombre(fd, "capital"),
      siren,
      rcs_ville: texte(fd, "rcs_ville"),
      adresse: texte(fd, "adresse"),
      code_postal: texte(fd, "code_postal"),
      ville: texte(fd, "ville"),
      tva_intra: texte(fd, "tva_intra").replace(/\s/g, "").toUpperCase(),
      email: texte(fd, "email"),
      telephone: texte(fd, "telephone"),
      iban: texte(fd, "iban").replace(/\s/g, "").toUpperCase(),
      bic: texte(fd, "bic").toUpperCase(),
      regime_tva: regime,
      tva_sur_debits: fd.get("tva_sur_debits") === "on",
      debut_exercice: debut,
      fin_exercice: fin,
      delai_paiement_jours: Math.round(nombre(fd, "delai_paiement_jours")),
      taux_penalites: texte(fd, "taux_penalites") || "3 fois le taux d'intérêt légal",
      prefixe_devis: texte(fd, "prefixe_devis").toUpperCase() || "DE",
      prefixe_facture: texte(fd, "prefixe_facture").toUpperCase() || "FA",
      mentions_libres: texte(fd, "mentions_libres", 2000),
      regime_fiscal: texte(fd, "regime_fiscal") === "ir" ? "ir" : "is",
      code_ape: texte(fd, "code_ape"),
    }).eq("id", entreprise.id);
    if (error) throw new Error(error.message);
  });
}
