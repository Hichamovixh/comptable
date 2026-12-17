"use server";

import { executer } from "@/lib/action";
import { contexteEcriture, dateOuNull, nombre, texte } from "@/lib/auth";
import { erreurCoordonnees } from "@/lib/banque/comptes";
import type { EtatAction } from "@/lib/types";

/** Coordonnées saisies, contrôlées avant l'appel (la base refait les mêmes contrôles). */
function coordonnees(fd: FormData) {
  const libelle = texte(fd, "libelle", 100);
  const banque = texte(fd, "banque", 100);
  const iban = texte(fd, "iban", 50).replace(/\s/g, "").toUpperCase();
  const bic = texte(fd, "bic", 20).replace(/\s/g, "").toUpperCase();
  const erreur = erreurCoordonnees(libelle, iban, bic);
  if (erreur) throw new Error(erreur);
  return { libelle, banque, iban, bic };
}

async function contexteAdmin() {
  const ctx = await contexteEcriture();
  if (!ctx.estAdmin) throw new Error("Comptes bancaires : réservé aux administrateurs de l'entreprise");
  return ctx;
}

export async function creerCompteBancaire(_: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteAdmin();
    const c = coordonnees(fd);
    const { error } = await supabase.rpc("creer_compte_bancaire", {
      p_entreprise: entreprise.id,
      p_libelle: c.libelle,
      p_banque: c.banque,
      p_iban: c.iban,
      p_bic: c.bic,
      p_par_defaut: fd.get("par_defaut") === "on",
    });
    if (error) throw new Error(error.message);
    return { ok: `Compte « ${c.libelle} » créé` };
  });
}

export async function modifierCompteBancaire(id: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase } = await contexteAdmin();
    const c = coordonnees(fd);
    const { error } = await supabase.rpc("modifier_compte_bancaire", { p_compte: id, p_libelle: c.libelle, p_banque: c.banque, p_iban: c.iban, p_bic: c.bic });
    if (error) throw new Error(error.message);
    return { ok: "Compte enregistré" };
  });
}

async function rpcAdmin(nom: string, params: Record<string, unknown>, ok: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase } = await contexteAdmin();
    const { error } = await supabase.rpc(nom, params);
    if (error) throw new Error(error.message);
    return { ok };
  });
}

export async function definirCompteParDefaut(id: string): Promise<EtatAction> {
  return rpcAdmin("definir_compte_bancaire_defaut", { p_compte: id }, "Compte par défaut modifié : son IBAN figurera sur les prochaines factures");
}

export async function archiverCompteBancaire(id: string): Promise<EtatAction> {
  return rpcAdmin("archiver_compte_bancaire", { p_compte: id, p_archiver: true }, "Compte archivé");
}

export async function reactiverCompteBancaire(id: string): Promise<EtatAction> {
  return rpcAdmin("archiver_compte_bancaire", { p_compte: id, p_archiver: false }, "Compte réactivé");
}

export async function supprimerCompteBancaire(id: string): Promise<EtatAction> {
  return rpcAdmin("supprimer_compte_bancaire", { p_compte: id }, "Compte supprimé");
}

export async function enregistrerVirementInterne(_: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase } = await contexteEcriture();
    const source = texte(fd, "compte_source_id", 36);
    const destination = texte(fd, "compte_destination_id", 36);
    if (!source || !destination) throw new Error("Choisissez le compte débité et le compte crédité");
    if (source === destination) throw new Error("Virement interne : choisissez deux comptes différents");
    const montant = nombre(fd, "montant");
    if (montant <= 0) throw new Error("Montant positif requis");
    const date = dateOuNull(fd, "date_virement");
    if (!date) throw new Error("Date du virement requise");
    const { error } = await supabase.rpc("virement_interne", {
      p_source: source,
      p_destination: destination,
      p_date: date,
      p_montant: montant,
      p_libelle: texte(fd, "libelle", 200),
    });
    if (error) throw new Error(error.message);
    return { ok: "Virement interne enregistré" };
  });
}

export async function supprimerVirementInterne(id: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase } = await contexteEcriture();
    const { error } = await supabase.rpc("supprimer_virement_interne", { p_virement: id });
    if (error) throw new Error(error.message);
    return { ok: "Virement supprimé" };
  });
}
