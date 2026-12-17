import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormulaireAction } from "@/components/FormulaireAction";
import { contexte } from "@/lib/auth";
import { empreinte, LIBELLES_CATEGORIE } from "@/lib/ereporting/calcul";
import { dateLimite, lirePeriodeER } from "@/lib/ereporting/periodes";
import { LIBELLES_FLUX, type FluxEReporting } from "@/lib/ereporting/regles";
import {
  calculerPeriode,
  chargerSources,
  COLONNES_DECLARATION,
  frequences,
  type DeclarationER,
  type EntrepriseER,
  type ParametresER,
} from "@/lib/ereporting/service";
import { aujourdhui, dateFr, eur } from "@/lib/format";
import { configurationPA } from "@/lib/pa";
import { LIBELLES_STATUT_EREPORTING } from "@/lib/pa/types";
import { actualiserPeriode, retransmettrePeriode, transmettrePeriode } from "../../actions";
import { COULEURS_STATUT_ER } from "../../libelles";
import { TableauDonnees } from "../../TableauDonnees";

export const metadata: Metadata = { title: "Période d'e-reporting" };

const fmtHorodatage = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" });

function libelleStatut(s: string): string {
  return LIBELLES_STATUT_EREPORTING[s as keyof typeof LIBELLES_STATUT_EREPORTING] ?? s;
}

export default async function PagePeriodeEReporting(props: PageProps<"/e-reporting/[flux]/[debut]">) {
  const { flux: fluxBrut, debut } = await props.params;
  if (fluxBrut !== "transactions" && fluxBrut !== "paiements") notFound();
  const flux: FluxEReporting = fluxBrut;
  const { supabase, entreprise, peutEcrire } = await contexte();
  const e = entreprise as unknown as EntrepriseER;
  const { data: p } = await supabase
    .from("ereporting_parametres")
    .select("active, debut, frequence_transactions, frequence_paiements")
    .eq("entreprise_id", e.id)
    .maybeSingle();
  const periode = lirePeriodeER(debut, frequences(e, p as ParametresER | null)[flux]);
  if (!periode) notFound();

  const [{ data: decl, error }, { data: pa }, sources] = await Promise.all([
    supabase.from("ereporting_declarations").select(COLONNES_DECLARATION).eq("entreprise_id", e.id).eq("flux", flux).eq("debut", periode.debut).order("version", { ascending: false }),
    supabase.from("pa_parametres").select("active").eq("entreprise_id", e.id).maybeSingle(),
    chargerSources(supabase, e.id, periode.debut, periode.fin),
  ]);
  if (error) throw new Error(error.message);
  const versions = (decl ?? []) as DeclarationER[];
  const courante = versions[0];
  const actuelles = calculerPeriode(e, flux, periode, sources);
  const modifiee = Boolean(courante && (courante.statut === "deposee" || courante.statut === "acceptee") && courante.empreinte !== empreinte(actuelles));
  const enCours = periode.fin >= aujourdhui();
  const config = configurationPA();
  const possible = peutEcrire && Boolean((pa as { active: boolean } | null)?.active) && config.configure && !enCours;
  const affichees = courante?.donnees ?? actuelles;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/e-reporting" className="btn" aria-label="Retour à l'e-reporting">←</Link>
        <h1 className="titre">{LIBELLES_FLUX[flux]} — {periode.libelle}</h1>
        {courante && <span className={`pastille ${COULEURS_STATUT_ER[courante.statut] ?? ""}`}>{libelleStatut(courante.statut)}</span>}
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <div className="carte"><p className="etiquette">Période</p><p>{dateFr(periode.debut)} → {dateFr(periode.fin)}</p></div>
        <div className="carte"><p className="etiquette">Opérations</p><p>{affichees.totaux.nb_operations}</p></div>
        <div className="carte"><p className="etiquette">HT / TVA</p><p>{eur(affichees.totaux.montant_ht)} / {eur(affichees.totaux.montant_tva)}</p></div>
        <div className="carte"><p className="etiquette">Date limite indicative</p><p>{enCours ? "Période en cours" : dateFr(dateLimite(periode))}</p></div>
      </div>

      {modifiee && (
        <p className="carte text-sm" role="note">
          <span className="font-medium text-danger">Données modifiées depuis la transmission</span> (factures, encaissements ou
          achats saisis ou corrigés après coup) : envoyez une déclaration rectificative avec « Retransmettre ». Nouveaux totaux :
          {" "}{actuelles.totaux.nb_operations} opération(s), {eur(actuelles.totaux.montant_ht)} HT, {eur(actuelles.totaux.montant_tva)} de TVA.
        </p>
      )}
      {affichees.alertes.length > 0 && (
        <div className="carte text-sm" role="note">
          <p className="font-medium text-danger">Points à vérifier</p>
          <ul className="ml-4 list-disc">{affichees.alertes.map((a) => <li key={a}>{a}</li>)}</ul>
        </div>
      )}

      {possible && (
        <div className="flex flex-wrap gap-2">
          {(!courante || courante.statut === "a_transmettre") && actuelles.totaux.nb_operations > 0 && (
            <FormulaireAction action={transmettrePeriode.bind(null, flux, periode.debut)} libelle={courante ? "Réessayer la transmission" : "Transmettre"}>{null}</FormulaireAction>
          )}
          {courante && (courante.statut === "rejetee" || modifiee) && (
            <FormulaireAction
              action={retransmettrePeriode.bind(null, flux, periode.debut)}
              libelle="Retransmettre"
              confirmation="Envoyer une nouvelle version de la déclaration de cette période, calculée avec les données actuelles ?"
            >
              {null}
            </FormulaireAction>
          )}
          {courante?.statut === "deposee" && (
            <FormulaireAction action={actualiserPeriode.bind(null, flux, periode.debut)} libelle="Actualiser le statut" variante="normal">{null}</FormulaireAction>
          )}
        </div>
      )}

      <section className="carte space-y-3" aria-labelledby="detail-donnees">
        <h2 id="detail-donnees" className="font-medium">{courante ? `Données de la version ${courante.version}` : "Aperçu des données (non transmises)"}</h2>
        <TableauDonnees donnees={affichees} />
        {flux === "transactions" && (
          <p className="text-xs text-discret">
            Hors e-reporting : {LIBELLES_CATEGORIE.facture_electronique.toLowerCase()}, transmise par la facture électronique.
          </p>
        )}
      </section>

      {versions.length > 0 && (
        <section className="carte space-y-3 overflow-x-auto" aria-labelledby="historique-er">
          <h2 id="historique-er" className="font-medium">Historique</h2>
          {versions.map((v) => (
            <div key={v.id} className="space-y-1">
              <p className="text-sm">
                Version {v.version}{v.remplace_id ? " (remplace la précédente)" : ""} — {libelleStatut(v.statut)}
                {v.identifiant_pa && <> · identifiant plateforme <code className="text-xs">{v.identifiant_pa}</code></>}
                {v.tentatives > 0 && <> · {v.tentatives} essai(s)</>}
              </p>
              {v.derniere_erreur && <p className="text-sm text-danger">{v.derniere_erreur}</p>}
              <table className="tableau">
                <thead><tr><th>Date</th><th>Statut</th><th>Détail</th></tr></thead>
                <tbody>
                  {[...v.historique].sort((a, b) => a.le.localeCompare(b.le)).map((h, i) => (
                    <tr key={`${h.statut}-${h.le}-${i}`}>
                      <td className="whitespace-nowrap">{fmtHorodatage.format(new Date(h.le))}</td>
                      <td>{libelleStatut(h.statut)}</td>
                      <td className="text-discret">{h.message ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
