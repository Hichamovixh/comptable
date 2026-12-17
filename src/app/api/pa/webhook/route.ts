import { NextResponse, type NextRequest } from "next/server";
import { configurationPA } from "@/lib/pa";
import { TAILLE_MAX_FICHIER_RECU } from "@/lib/pa/evenement-generique";
import { enregistrerFactureRecue, estErreurDefinitive } from "@/lib/pa/reception";
import { ErreurPA, type EvenementWebhook } from "@/lib/pa/types";
import { cleSecreteConfiguree, supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;

// Corps JSON : fichier en base64 (+ 1/3) et enveloppe
const TAILLE_MAX_CORPS = Math.ceil((TAILLE_MAX_FICHIER_RECU * 4) / 3) + 64 * 1024;

function reponse(statut: number, corps: Record<string, unknown>) {
  return NextResponse.json(corps, { status: statut, headers: { "Cache-Control": "no-store" } });
}

/**
 * Webhook de la plateforme agréée (statuts du cycle de vie, factures reçues, statuts d'e-reporting).
 * - signature HMAC vérifiée en temps constant (PA_WEBHOOK_SECRET), horodatage borné (anti-rejeu) ;
 * - idempotent : un événement déjà traité répond 200 sans rien refaire ;
 * - 4xx : événement invalide (ne pas renvoyer) ; 500 : erreur temporaire (la plateforme réessaie).
 */
export async function POST(request: NextRequest) {
  const config = configurationPA();
  if (!config.configure || !process.env.PA_WEBHOOK_SECRET || !cleSecreteConfiguree()) {
    return reponse(503, { erreur: "Webhook de la plateforme agréée non configuré" });
  }
  const fournisseur = config.fournisseur;

  const annonce = Number(request.headers.get("content-length") ?? "0");
  if (annonce > TAILLE_MAX_CORPS) return reponse(413, { erreur: "Événement trop volumineux" });
  const corps = await request.text();
  if (Buffer.byteLength(corps, "utf8") > TAILLE_MAX_CORPS) return reponse(413, { erreur: "Événement trop volumineux" });

  try {
    fournisseur.verifierWebhook(corps, request.headers, new Date());
  } catch (e) {
    // Aucun détail sur la cause exacte (signature, horodatage) côté appelant
    console.warn("Webhook PA refusé :", e instanceof ErreurPA ? e.message : "signature");
    return reponse(401, { erreur: "Signature invalide" });
  }

  let evenement: EvenementWebhook;
  try {
    evenement = fournisseur.interpreterWebhook(corps);
  } catch (e) {
    return reponse(400, { erreur: e instanceof ErreurPA ? e.message : "Événement illisible" });
  }

  const admin = supabaseAdmin();
  const cle = `${fournisseur.nom}:${evenement.id}`;
  const { data: deja, error: eLecture } = await admin.from("pa_evenements").select("cle").eq("cle", cle).maybeSingle();
  if (eLecture) {
    console.error("Webhook PA : lecture des événements", eLecture.message);
    return reponse(500, { erreur: "Erreur de traitement" });
  }
  if (deja) return reponse(200, { recu: true, deja_traite: true });

  try {
    if (evenement.type === "statut") {
      const { data: t, error } = await admin
        .from("pa_transmissions")
        .select("id")
        .eq("fournisseur", fournisseur.nom)
        .eq("identifiant_pa", evenement.identifiant)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!t) {
        // Facture inconnue (autre environnement, transmission supprimée) : réessayer ne changerait rien
        console.warn("Webhook PA : statut pour une facture inconnue", evenement.identifiant.slice(0, 60));
      } else {
        const transmission = (t as { id: string }).id;
        const { error: eMaj } = await admin.rpc("_pa_maj_statut", {
          p_transmission: transmission,
          p_statut: evenement.statut,
          p_le: evenement.le,
          p_message: evenement.message ?? null,
          p_evenement: cle,
        });
        if (eMaj) throw new Error(eMaj.message);
      }
    } else if (evenement.type === "statut_ereporting") {
      const { data: d, error } = await admin
        .from("ereporting_declarations")
        .select("id")
        .eq("fournisseur", fournisseur.nom)
        .eq("identifiant_pa", evenement.identifiant)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!d) {
        console.warn("Webhook PA : statut pour une déclaration d'e-reporting inconnue", evenement.identifiant.slice(0, 60));
      } else {
        const declaration = (d as { id: string }).id;
        const { error: eMaj } = await admin.rpc("_ereporting_maj_statut", {
          p_declaration: declaration,
          p_statut: evenement.statut,
          p_le: evenement.le,
          p_message: evenement.message ?? null,
          p_evenement: cle,
        });
        if (eMaj) throw new Error(eMaj.message);
      }
    } else if (evenement.type === "facture_recue") {
      await enregistrerFactureRecue(admin, fournisseur, evenement);
    }
    const { error: eNote } = await admin.rpc("_pa_noter_evenement", { p_cle: cle, p_type: evenement.type });
    if (eNote) throw new Error(eNote.message);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Erreur inconnue";
    if (estErreurDefinitive(e)) {
      console.warn("Webhook PA : événement non enregistrable", evenement.type, message);
      return reponse(422, { erreur: message });
    }
    console.error("Webhook PA", evenement.type, message);
    return reponse(500, { erreur: "Erreur de traitement" });
  }
  return reponse(200, { recu: true });
}
