import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { adresseSite } from "@/lib/adresse-site";
import { emailConfigure, envoyerEmail } from "@/lib/email";
import { corpsEnvoi, sujetEnvoi } from "@/lib/envoi";
import { exemplaireFacturX, type FactureArchivable } from "@/lib/facturx/archive";
import { nomFichierFacture } from "@/lib/facturx/chemin";
import { aujourdhui } from "@/lib/format";
import { habillageEmail } from "@/lib/identite-serveur";
import { partiesFacture } from "@/lib/mentions";
import { configurationPA } from "@/lib/pa";
import { synchroniserPA, type BilanSynchronisation } from "@/lib/pa/transmission";
import { synchroniserEReporting, type BilanEReporting } from "@/lib/ereporting/service";
import { sujetRelance, texteRelance, type NiveauRelance } from "@/lib/relances";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { consommerUsageServeur } from "@/lib/usage";
import type { Client, Entreprise } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_EMAILS = 200;

function autorise(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  const recu = request.headers.get("authorization") ?? "";
  if (!secret) return false;
  const attendu = Buffer.from(`Bearer ${secret}`);
  const fourni = Buffer.from(recu);
  return attendu.length === fourni.length && timingSafeEqual(attendu, fourni);
}

type Ligne = FactureArchivable & { clients: Client; entreprises: Entreprise };

/**
 * Tâche quotidienne (Vercel Cron, voir vercel.json) :
 * 1. génère les factures récurrentes dues, envoie celles marquées « envoi automatique » ;
 * 2. envoie les relances automatiques dues ;
 * 3. facture électronique : synchronise les statuts en attente auprès de la plateforme agréée ;
 * 4. e-reporting : prépare et transmet les périodes échues, actualise les statuts.
 * Idempotente : une double exécution ne crée ni facture ni relance en double.
 */
export async function GET(request: NextRequest) {
  if (!autorise(request)) return new NextResponse("Non autorisé", { status: 401 });
  const admin = supabaseAdmin();
  // Liens envoyés aux clients : adresse configurée (obligatoire en production, jamais l'en-tête Host)
  const production = process.env.NODE_ENV === "production";
  let base: string;
  try {
    base = process.env.NEXT_PUBLIC_SITE_URL || production
      ? adresseSite(process.env.NEXT_PUBLIC_SITE_URL, production)
      : request.nextUrl.origin;
  } catch (e) {
    console.error("Tâche quotidienne", e);
    return NextResponse.json({ erreur: e instanceof Error ? e.message : "Adresse du site" }, { status: 500 });
  }
  // Date du jour au fuseau de Paris (comme les dates saisies dans l'application), pas en UTC
  const jour = aujourdhui();
  const bilan = {
    factures_generees: 0, factures_envoyees: 0, relances_envoyees: 0, erreurs: [] as string[],
    plateforme_agreee: null as Omit<BilanSynchronisation, "erreurs"> | null,
    ereporting: null as Omit<BilanEReporting, "erreurs"> | null,
  };
  let emails = 0;

  // 1. Factures récurrentes
  const { data: generees, error: e1 } = await admin.rpc("_generer_factures_recurrentes", { p_date: jour });
  if (e1) bilan.erreurs.push(`récurrences : ${e1.message}`);
  const lignes = (generees ?? []) as { facture_id: string; emise: boolean; envoyer: boolean; entreprise_id: string }[];
  bilan.factures_generees = lignes.length;

  if (emailConfigure()) {
    for (const g of lignes.filter((x) => x.envoyer)) {
      if (emails >= MAX_EMAILS) break;
      try {
        const { data } = await admin
          .from("factures")
          .select("*, clients(*), entreprises(*), origine:facture_origine_id(numero, date_emission)")
          .eq("id", g.facture_id)
          .single();
        const f = data as Ligne;
        const destinataire = f.clients.email;
        if (!destinataire) throw new Error(`${f.numero} : client sans email`);
        await consommerUsageServeur(admin, f.entreprise_id, "email");
        const { emetteur, client } = partiesFacture(f, f.entreprises, f.clients);
        const pdf = await exemplaireFacturX(admin, f, f.entreprises, f.clients);
        const { data: jeton } = await admin.rpc("_creer_partage", { p_type: "facture", p_document: f.id, p_entreprise: f.entreprise_id });
        const textes = {
          type: "facture" as const, numero: String(f.numero), montantTtc: Number(f.total_ttc), echeance: f.date_echeance,
          client: client.nom, entreprise: emetteur.raison_sociale, lien: `${base}/p/${jeton}`,
        };
        await envoyerEmail({
          a: destinataire,
          sujet: sujetEnvoi(textes),
          texte: corpsEnvoi(textes),
          repondreA: emetteur.email || undefined,
          nomExpediteur: emetteur.raison_sociale,
          pieces: [{ nom: nomFichierFacture(String(f.numero), "pdf"), contenu: pdf, type: "application/pdf" }],
          habillage: await habillageEmail(admin, f.entreprise_id, typeof jeton === "string" ? jeton : null, base),
        });
        await admin.rpc("_noter_envoi_auto", { p_jeton: jeton, p_destinataire: destinataire });
        bilan.factures_envoyees++;
        emails++;
      } catch (e) {
        bilan.erreurs.push(`envoi facture : ${e instanceof Error ? e.message : e}`);
      }
    }

    // 2. Relances automatiques
    const { data: dues, error: e2 } = await admin.rpc("_relances_auto_dues", { p_date: jour });
    if (e2) bilan.erreurs.push(`relances : ${e2.message}`);
    const entreprises = new Map<string, Entreprise>();
    for (const r of (dues ?? []) as { entreprise_id: string; facture_id: string; niveau: NiveauRelance; numero: string; email: string; reste: number; date_echeance: string }[]) {
      if (emails >= MAX_EMAILS) break;
      try {
        if (!entreprises.has(r.entreprise_id)) {
          const { data } = await admin.from("entreprises").select("*").eq("id", r.entreprise_id).single();
          entreprises.set(r.entreprise_id, data as Entreprise);
        }
        const e = entreprises.get(r.entreprise_id)!;
        await consommerUsageServeur(admin, r.entreprise_id, "email");
        const { data: f } = await admin.from("factures").select("date_emission, client_snapshot, societe_snapshot").eq("id", r.facture_id).single();
        const { data: jeton } = await admin.rpc("_creer_partage", { p_type: "facture", p_document: r.facture_id, p_entreprise: r.entreprise_id });
        const infos = {
          numero: r.numero,
          dateEmission: (f as { date_emission: string } | null)?.date_emission,
          echeance: r.date_echeance,
          reste: Number(r.reste),
          entreprise: e.raison_sociale,
          lien: `${base}/p/${jeton}`,
          iban: (f as { societe_snapshot: { iban?: string } | null } | null)?.societe_snapshot?.iban || e.iban || undefined,
          tauxPenalites: e.taux_penalites,
          professionnel: (f as { client_snapshot: { est_professionnel?: boolean } | null } | null)?.client_snapshot?.est_professionnel ?? true,
        };
        await envoyerEmail({
          a: r.email,
          sujet: sujetRelance(r.niveau, infos),
          texte: texteRelance(r.niveau, infos),
          repondreA: e.email || undefined,
          nomExpediteur: e.raison_sociale,
          habillage: await habillageEmail(admin, r.entreprise_id, typeof jeton === "string" ? jeton : null, base),
        });
        await admin.rpc("_enregistrer_relance_auto", { p_facture: r.facture_id, p_niveau: r.niveau, p_destinataire: r.email });
        bilan.relances_envoyees++;
        emails++;
      } catch (err) {
        bilan.erreurs.push(`relance ${r.numero} : ${err instanceof Error ? err.message : err}`);
      }
    }
  }

  // 3. Facture électronique (plateforme agréée)
  const pa = configurationPA();
  if (pa.configure) {
    try {
      const { erreurs, ...resultat } = await synchroniserPA(admin, pa.fournisseur);
      bilan.plateforme_agreee = resultat;
      bilan.erreurs.push(...erreurs.map((e) => `plateforme agréée : ${e}`));
    } catch (e) {
      bilan.erreurs.push(`plateforme agréée : ${e instanceof Error ? e.message : e}`);
    }
    // 4. E-reporting (périodes échues, statuts)
    try {
      const { erreurs, ...resultat } = await synchroniserEReporting(admin, pa.fournisseur, jour);
      bilan.ereporting = resultat;
      bilan.erreurs.push(...erreurs.map((e) => `e-reporting : ${e}`));
    } catch (e) {
      bilan.erreurs.push(`e-reporting : ${e instanceof Error ? e.message : e}`);
    }
  }

  if (bilan.erreurs.length) console.error("Tâche quotidienne", bilan.erreurs);
  return NextResponse.json(bilan);
}
