import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DocumentImprimable } from "@/components/DocumentImprimable";
import { ajouterJours, aujourdhui, dateFr, eur } from "@/lib/format";
import { MARQUE } from "@/lib/marque";
import { mentionsDevis, mentionsFacture } from "@/lib/mentions";
import { habillagePublic } from "@/lib/identite-serveur";
import { lireDocumentPublic } from "@/lib/public";
import { createClient } from "@/lib/supabase/server";
import { repondreDevis } from "./actions";
import { ReponseDevis } from "./ReponseDevis";

export const metadata: Metadata = { title: "Document", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function DocumentPartage(props: PageProps<"/p/[jeton]">) {
  const { jeton } = await props.params;
  const doc = await lireDocumentPublic(jeton, true);
  if (!doc) notFound();
  const { entreprise: e, client: c } = doc;
  // Strict nécessaire à l'habillage (couleur, présence du logo) ; le logo est servi par /p/[jeton]/logo
  const habillage = await habillagePublic(await createClient(), jeton);

  if (doc.type === "devis") {
    const d = doc.document;
    const expire = ajouterJours(d.date_devis, d.validite_jours) < aujourdhui();
    const repondu = d.statut === "accepte" || d.statut === "refuse" || Boolean(d.facture_id);
    return (
      <div className="min-h-screen space-y-4 bg-fond py-6 print:bg-white print:py-0">
        <p className="no-print text-center text-sm text-discret">Devis transmis par <strong>{e.raison_sociale}</strong></p>
        {repondu ? (
          <p className={`carte no-print mx-auto max-w-[210mm] text-center ${d.statut === "refuse" ? "" : "border-succes text-succes"}`}>
            {d.statut === "refuse" ? "Ce devis a été décliné" : "Ce devis a été accepté"}
            {d.reponse_par && ` par ${d.reponse_par}`}{d.reponse_le && ` le ${dateFr(d.reponse_le.slice(0, 10))}`}.
          </p>
        ) : expire ? (
          <p className="carte no-print mx-auto max-w-[210mm] text-center text-danger">
            Ce devis a expiré le {dateFr(ajouterJours(d.date_devis, d.validite_jours))} : contactez {e.raison_sociale}{e.email ? ` (${e.email})` : ""}.
          </p>
        ) : (
          <ReponseDevis action={repondreDevis.bind(null, jeton)} />
        )}
        <DocumentImprimable
          titre="Devis"
          numero={d.numero}
          emetteur={e}
          client={c}
          date={d.date_devis}
          infos={[]}
          objet={d.objet}
          lignes={d.lignes}
          ventilation={d.ventilation_tva}
          total_ht={d.total_ht}
          total_tva={d.total_tva}
          total_ttc={d.total_ttc}
          notes={d.notes}
          intro={d.texte_intro}
          conclusion={d.texte_conclusion}
          habillage={habillage}
          mentions={mentionsDevis(d, e)}
          signature={!repondu}
        />
        <p className="no-print text-center text-xs text-discret">Envoyé avec {MARQUE.nom}</p>
      </div>
    );
  }

  const f = doc.document;
  const emetteur = f.societe_snapshot ? { ...e, ...f.societe_snapshot } : e;
  const client = f.client_snapshot ?? c;
  const { infos, mentions } = mentionsFacture(f, emetteur, client, doc.origine);
  const avoir = f.type === "avoir";
  return (
    <div className="min-h-screen space-y-4 bg-fond py-6 print:bg-white print:py-0">
      <div className="carte no-print mx-auto flex max-w-[210mm] flex-wrap items-center gap-3">
        <div className="mr-auto text-sm">
          <p>{avoir ? "Avoir" : "Facture"} <strong>{f.numero}</strong> de <strong>{emetteur.raison_sociale}</strong> — {eur(f.total_ttc)}</p>
          {!avoir && f.date_echeance && <p className="text-discret">À régler avant le {dateFr(f.date_echeance)}{emetteur.iban && ` par virement : ${emetteur.iban} (référence ${f.numero})`}</p>}
        </div>
        <a href={`/p/${jeton}/pdf`} className="btn-primaire">Télécharger le PDF</a>
      </div>
      <DocumentImprimable
        titre={avoir ? "Avoir" : f.est_acompte ? "Facture d'acompte" : "Facture"}
        numero={f.numero ?? ""}
        emetteur={emetteur}
        client={client}
        date={f.date_emission}
        infos={infos}
        objet={f.objet}
        lignes={f.lignes}
        ventilation={f.ventilation_tva}
        total_ht={f.total_ht}
        total_tva={f.total_tva}
        total_ttc={f.total_ttc}
        notes={f.notes}
        intro={f.texte_intro}
        conclusion={f.texte_conclusion}
        habillage={habillage}
        mentions={mentions}
        referenceVirement={!avoir && f.numero ? f.numero : undefined}
      />
      <p className="no-print text-center text-xs text-discret">PDF au format électronique Factur-X (EN 16931) · Envoyé avec {MARQUE.nom}</p>
    </div>
  );
}
