"use server";

import { executer } from "@/lib/action";
import { contexte, nombre, texte } from "@/lib/auth";
import { modeReglementValide, validerCouleurAccent, validerEscompte } from "@/lib/identite";
import { lireIdentite } from "@/lib/identite-serveur";
import { cheminLogo, preparerLogo } from "@/lib/logo";
import type { EtatAction } from "@/lib/types";

/** Réglages des documents : administrateurs seulement (la RLS l'impose aussi, abonnement actif compris). */
async function contexteAdmin() {
  const ctx = await contexte();
  if (!ctx.estAdmin || !ctx.peutEcrire) throw new Error("Réservé aux administrateurs");
  return ctx;
}

/** Présentation des documents : couleur d'accent, textes par défaut, conditions de paiement, pied de page libre. */
export async function enregistrerPresentation(_: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteAdmin();
    const choix = texte(fd, "couleur", 20);
    const couleur = validerCouleurAccent(choix === "personnalisee" ? texte(fd, "couleur_perso", 20) : choix);
    const escompte = validerEscompte(nombre(fd, "escompte_taux"), nombre(fd, "escompte_jours"));
    const { error } = await supabase.from("identite_documents").upsert(
      {
        entreprise_id: entreprise.id,
        couleur_accent: couleur,
        intro_devis: texte(fd, "intro_devis", 2000),
        conclusion_devis: texte(fd, "conclusion_devis", 2000),
        intro_facture: texte(fd, "intro_facture", 2000),
        conclusion_facture: texte(fd, "conclusion_facture", 2000),
        ...escompte,
        mode_reglement: modeReglementValide(texte(fd, "mode_reglement", 20)),
      },
      { onConflict: "entreprise_id" },
    );
    if (error) throw new Error(error.message);
    // Pied de page libre : s'ajoute aux mentions légales obligatoires, qui restent toujours imprimées
    const { error: e2 } = await supabase.from("entreprises").update({ mentions_libres: texte(fd, "mentions_libres", 2000) }).eq("id", entreprise.id);
    if (e2) throw new Error(e2.message);
    return { ok: "Présentation des documents enregistrée" };
  });
}

/** Envoi ou remplacement du logo : contrôlé, ré-encodé (PNG sans transparence ni métadonnées), puis stocké. */
export async function envoyerLogo(_: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteAdmin();
    const fichier = fd.get("logo");
    if (!(fichier instanceof File) || fichier.size === 0) throw new Error("Choisissez un fichier PNG ou JPEG");
    const logo = await preparerLogo(Buffer.from(await fichier.arrayBuffer()));
    const ancien = (await lireIdentite(supabase, entreprise.id)).logo_chemin;

    const chemin = cheminLogo(entreprise.id);
    const depot = await supabase.storage.from("logos").upload(chemin, logo.png, { contentType: "image/png", upsert: false, cacheControl: "3600" });
    if (depot.error) throw new Error(`Logo non enregistré : ${depot.error.message}`);
    const { error } = await supabase.from("identite_documents").upsert(
      {
        entreprise_id: entreprise.id,
        logo_chemin: chemin,
        logo_largeur: logo.largeur,
        logo_hauteur: logo.hauteur,
        logo_maj: new Date().toISOString(),
      },
      { onConflict: "entreprise_id" },
    );
    if (error) {
      await supabase.storage.from("logos").remove([chemin]);
      throw new Error(error.message);
    }
    if (ancien && ancien !== chemin) {
      const { error: e2 } = await supabase.storage.from("logos").remove([ancien]);
      if (e2) console.error("Ancien logo non supprimé", e2.message);
    }
    return { ok: ancien ? "Logo remplacé" : "Logo enregistré" };
  });
}

export async function supprimerLogo(): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteAdmin();
    const ancien = (await lireIdentite(supabase, entreprise.id)).logo_chemin;
    if (!ancien) return { ok: "Aucun logo" };
    const { error } = await supabase
      .from("identite_documents")
      .update({ logo_chemin: null, logo_largeur: null, logo_hauteur: null, logo_maj: null })
      .eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.message);
    const { error: e2 } = await supabase.storage.from("logos").remove([ancien]);
    if (e2) console.error("Logo non supprimé du stockage", e2.message);
    return { ok: "Logo supprimé" };
  });
}
