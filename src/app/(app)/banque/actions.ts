"use server";

import { executer } from "@/lib/action";
import { contexteEcriture, texte } from "@/lib/auth";
import { compteParDefaut, comptesActifs, detecterCompte, IMPORT_AUTOMATIQUE, nomCompte } from "@/lib/banque/comptes";
import { lireReleve } from "@/lib/banque/releve";
import { rapprochementsCertains, type FactureOuverte, type OperationBancaire } from "@/lib/banque/suggestions";
import { listerComptesBancaires, listerFacturesOuvertes } from "@/lib/banque/requetes";
import type { EtatAction } from "@/lib/types";
import { consommerUsage } from "@/lib/usage";

const TAILLE_MAX = 5 * 1024 * 1024;
const CONTREPARTIES = new Set(["101300", "455000", "768000", "771000", "445670", "445710", "444000", "641000", "645000", "627000", "661000", "164000", "580000", "108000", "457000"]);

export async function importerReleve(_: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const fichier = fd.get("releve");
    if (!(fichier instanceof File) || fichier.size === 0) throw new Error("Choisissez un fichier CSV, OFX ou QIF");
    if (fichier.size > TAILLE_MAX) throw new Error("Fichier trop volumineux (5 Mo max)");
    const lecture = lireReleve(new Uint8Array(await fichier.arrayBuffer()));
    if (lecture.operations.length === 0) throw new Error("Aucune opération lisible dans ce fichier");
    if (lecture.operations.length > 5000) throw new Error("5 000 opérations maximum par import");

    // Compte du relevé : choisi, ou reconnu dans le fichier (IBAN / numéro de compte), sinon compte par défaut
    const actifs = comptesActifs(await listerComptesBancaires(supabase, entreprise.id));
    const detecte = detecterCompte(lecture.identifiant, actifs);
    const choix = texte(fd, "compte_bancaire_id", 36) || IMPORT_AUTOMATIQUE;
    const compte = choix === IMPORT_AUTOMATIQUE ? detecte ?? compteParDefaut(actifs) : actifs.find((c) => c.id === choix);
    if (!compte) throw new Error(choix === IMPORT_AUTOMATIQUE ? "Aucun compte bancaire actif : créez-en un (Banque › Comptes bancaires)" : "Compte bancaire introuvable ou archivé");
    if (detecte && detecte.id !== compte.id) {
      throw new Error(`Ce relevé appartient au compte « ${nomCompte(detecte)} » (identifiant lu dans le fichier) : choisissez ce compte ou « Détection automatique »`);
    }
    await consommerUsage(supabase, entreprise.id, "import_bancaire");

    let ajoutees = 0;
    for (let i = 0; i < lecture.operations.length; i += 500) {
      const lot = lecture.operations.slice(i, i + 500).map((o) => ({
        entreprise_id: entreprise.id,
        compte_bancaire_id: compte.id,
        date_operation: o.date,
        libelle: o.libelle,
        montant: o.montant,
        empreinte: o.empreinte,
      }));
      const { data, error } = await supabase
        .from("operations_bancaires")
        .upsert(lot, { onConflict: "entreprise_id,compte_bancaire_id,empreinte", ignoreDuplicates: true })
        .select("id");
      if (error) throw new Error(error.message);
      ajoutees += data?.length ?? 0;
    }
    const doublons = lecture.operations.length - ajoutees;
    return {
      ok: `${ajoutees} opération(s) importée(s) sur ${nomCompte(compte)}` +
        (choix === IMPORT_AUTOMATIQUE && detecte ? " (compte reconnu dans le fichier)" : "") +
        (doublons ? `, ${doublons} déjà présente(s)` : "") +
        (lecture.ignorees ? `, ${lecture.ignorees} ligne(s) ignorée(s)` : "") + ".",
    };
  });
}

async function rpc(nom: string, params: Record<string, unknown>) {
  const { supabase } = await contexteEcriture();
  const { error } = await supabase.rpc(nom, params);
  if (error) throw new Error(error.message);
}

export async function rapprocherFacture(op: string, facture: string): Promise<EtatAction> {
  return executer(() => rpc("rapprocher_facture", { p_op: op, p_facture: facture }));
}

export async function rapprocherFactureChoisie(op: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  const facture = texte(fd, "facture_id", 36);
  if (!facture) return { erreur: "Choisissez une facture" };
  return executer(() => rpc("rapprocher_facture", { p_op: op, p_facture: facture }));
}

export async function rapprocherDepense(op: string, depense: string): Promise<EtatAction> {
  return executer(() => rpc("rapprocher_depense", { p_op: op, p_depense: depense }));
}

export async function creerDepenseDepuisOperation(op: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  return executer(() =>
    rpc("creer_depense_depuis_operation", {
      p_op: op,
      p_fournisseur: texte(fd, "fournisseur", 200),
      p_compte: texte(fd, "compte", 10),
      p_taux_tva: Number(texte(fd, "taux_tva", 5) || "20"),
      p_libelle: texte(fd, "libelle"),
    }),
  );
}

export async function creerOdDepuisOperation(op: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  const contrepartie = texte(fd, "contrepartie", 10);
  if (!CONTREPARTIES.has(contrepartie)) return { erreur: "Nature de l'opération invalide" };
  return executer(() => rpc("creer_od_depuis_operation", { p_op: op, p_contrepartie: contrepartie, p_libelle: texte(fd, "libelle") }));
}

export async function rapprocherVirementInterne(op: string, _: EtatAction, fd: FormData): Promise<EtatAction> {
  const autre = texte(fd, "autre_compte_id", 36);
  if (!autre) return { erreur: "Choisissez l'autre compte du virement" };
  return executer(async () => {
    await rpc("rapprocher_virement_interne", { p_op: op, p_autre_compte: autre });
    return { ok: "Virement interne rapproché" };
  });
}

export async function ignorerOperation(op: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { error } = await supabase
      .from("operations_bancaires")
      .update({ statut: "ignoree" })
      .eq("id", op)
      .eq("entreprise_id", entreprise.id)
      .eq("statut", "a_traiter");
    if (error) throw new Error(error.message);
  });
}

export async function annulerRapprochement(op: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { data } = await supabase.from("operations_bancaires").select("statut").eq("id", op).eq("entreprise_id", entreprise.id).maybeSingle();
    if ((data as { statut: string } | null)?.statut === "ignoree") {
      const { error } = await supabase.from("operations_bancaires").update({ statut: "a_traiter" }).eq("id", op);
      if (error) throw new Error(error.message);
      return;
    }
    await rpc("annuler_rapprochement", { p_op: op });
  });
}

export async function supprimerOperation(op: string): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const { error } = await supabase.from("operations_bancaires").delete().eq("id", op).eq("entreprise_id", entreprise.id).neq("statut", "rapprochee");
    if (error) throw new Error(error.message);
  });
}

export async function rapprochementAutomatique(): Promise<EtatAction> {
  return executer(async () => {
    const { supabase, entreprise } = await contexteEcriture();
    const [{ data: ops }, factures] = await Promise.all([
      supabase.from("operations_bancaires").select("*").eq("entreprise_id", entreprise.id).eq("statut", "a_traiter").gt("montant", 0),
      listerFacturesOuvertes(supabase, entreprise.id),
    ]);
    const paires = rapprochementsCertains((ops ?? []) as OperationBancaire[], factures as FactureOuverte[]);
    let ok = 0;
    for (const p of paires) {
      const { error } = await supabase.rpc("rapprocher_facture", { p_op: p.op, p_facture: p.facture });
      if (!error) ok++;
    }
    return { ok: ok ? `${ok} encaissement(s) rapproché(s) automatiquement.` : "Aucun rapprochement certain trouvé." };
  });
}
