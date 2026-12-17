import type { Metadata } from "next";
import Link from "next/link";
import { FormulaireAction } from "@/components/FormulaireAction";
import { AvertissementCases, TableauDeclaration } from "@/components/TableauDeclaration";
import { ZoneAnnonces } from "@/components/ZoneAnnonces";
import { contexte } from "@/lib/auth";
import { chargerTva, lireParamsTva, type ParamsTva } from "@/lib/declarations/chargement";
import { declarationTvaApplicable } from "@/lib/declarations/tva";
import { aujourdhui, dateFr, eur, jourParis } from "@/lib/format";
import { annulerLiquidation, enregistrerAcomptesCA12, liquiderTva } from "../actions";

export const metadata: Metadata = { title: "Déclaration de TVA" };

function lien(p: ParamsTva, change: Record<string, string>, base?: string): string {
  const q = new URLSearchParams({ formulaire: p.formulaire, annee: String(p.annee), rythme: p.rythme, debut: p.periode.debut, ...(base ? { base } : {}), ...change });
  return `?${q.toString()}`;
}

export default async function PageDeclarationTva(props: PageProps<"/declarations/tva">) {
  const sp = await props.searchParams;
  const { supabase, entreprise, peutEcrire, estAdmin } = await contexte();
  const jour = aujourdhui();
  const p = lireParamsTva(sp, entreprise, jour);
  if (!p) {
    return (
      <div className="space-y-4">
        <h1 className="titre">Déclaration de TVA</h1>
        <p className="carte text-sm">{declarationTvaApplicable(entreprise.regime_tva).message} Suivi du chiffre d&apos;affaires : <Link href="/tva" className="text-accent hover:underline">TVA</Link>.</p>
      </div>
    );
  }
  const base = sp.base === "exercice" ? "exercice" : undefined;
  const { declaration: d, enregistree, derniere, historique, acomptesSaisis, acomptesEstimes } = await chargerTva(supabase, entreprise, p);
  const r = d.resultat;
  const terminee = p.periode.fin < jour;
  const erreurs = d.controles.filter((c) => c.niveau === "erreur");
  const requete = new URLSearchParams({ type: "tva", formulaire: p.formulaire, annee: String(p.annee), rythme: p.rythme, debut: p.periode.debut, fin: p.periode.fin, ...(sp.base === "exercice" ? { base: "exercice" } : {}) }).toString();
  const exerciceCivil = entreprise.debut_exercice.endsWith("-01-01") && entreprise.fin_exercice.endsWith("-12-31");

  return (
    <div className="space-y-4">
      <ZoneAnnonces>
        <div className="flex flex-wrap items-center gap-2">
          <div className="mr-auto">
            <h1 className="titre">Déclaration de TVA {p.formulaire}</h1>
            <p className="text-sm text-discret">{d.cerfa} · {p.periode.libelle} (du {dateFr(p.periode.debut)} au {dateFr(p.periode.fin)})</p>
          </div>
          <Link className="btn" href={`/imprimer/declarations?${requete}`}>Imprimer</Link>
          <a className="btn" href={`/api/declarations?${requete}`}>Export CSV</a>
        </div>

        <nav className="flex flex-wrap items-center gap-2 text-sm" aria-label="Formulaire et période">
          {(["CA3", "CA12"] as const).map((f) => (
            <Link key={f} href={lien(p, { formulaire: f, debut: "" })} className={f === p.formulaire ? "btn border-accent" : "btn"} aria-current={f === p.formulaire ? "page" : undefined}>
              {f === "CA3" ? "CA3 (réel normal)" : "CA12 (simplifié)"}
            </Link>
          ))}
          {p.formulaire === "CA3" && (["mois", "trimestre"] as const).map((rq) => (
            <Link key={rq} href={lien(p, { rythme: rq, debut: "" })} className={rq === p.rythme ? "btn border-accent" : "btn"} aria-current={rq === p.rythme ? "page" : undefined}>
              {rq === "mois" ? "Mensuelle" : "Trimestrielle"}
            </Link>
          ))}
          {p.formulaire === "CA12" && !exerciceCivil && (
            <Link href={lien(p, { debut: "" }, base ? undefined : "exercice")} className="btn">{base ? "Année civile" : "Exercice (CA12E)"}</Link>
          )}
          <Link className="btn" href={lien(p, { annee: String(p.annee - 1), debut: "" }, base)} aria-label={`Année ${p.annee - 1}`}>←</Link>
          <span className="tabular-nums">{p.annee}</span>
          <Link className="btn" href={lien(p, { annee: String(p.annee + 1), debut: "" }, base)} aria-label={`Année ${p.annee + 1}`}>→</Link>
        </nav>
        {p.periodes.length > 1 && (
          <nav className="flex flex-wrap gap-1 text-sm" aria-label="Période">
            {p.periodes.map((x) => {
              const liquidee = historique.some((h) => h.debut === x.debut);
              return (
                <Link key={x.debut} href={lien(p, { debut: x.debut }, base)} className={x.debut === p.periode.debut ? "btn border-accent" : "btn"} aria-current={x.debut === p.periode.debut ? "page" : undefined}>
                  {x.libelle}{liquidee ? " ✓" : ""}
                </Link>
              );
            })}
          </nav>
        )}

        <AvertissementCases />

        <section className="carte space-y-3">
          <h2 className="font-medium">Résultat</h2>
          <p className="text-lg">
            {p.formulaire === "CA12"
              ? r.soldeAPayer > 0 ? <>Solde à payer : <strong>{eur(r.soldeAPayer)}</strong></> : r.excedent > 0 ? <>Excédent d&apos;acomptes : <strong>{eur(r.excedent)}</strong></> : r.credit > 0 ? <>Crédit de TVA : <strong>{eur(r.credit)}</strong></> : <>Rien à payer</>
              : r.tvaNette > 0 ? <>TVA nette à payer : <strong>{eur(r.tvaNette)}</strong></> : <>Crédit de TVA à reporter : <strong>{eur(r.credit)}</strong></>}
          </p>
          {enregistree ? (
            <div className="space-y-2 text-sm">
              <p>
                <span className="pastille border-succes text-succes">Liquidée</span> le {dateFr(jourParis(enregistree.liquidee_le))} : écriture passée au {dateFr(enregistree.fin)},
                période verrouillée (encaissements, dépenses avec TVA et émissions de factures datés de la période refusés).
                Payez ensuite la TVA depuis <Link href="/banque" className="text-accent hover:underline">Banque</Link> (« Paiement de TVA »).
              </p>
              {estAdmin && peutEcrire && derniere?.id === enregistree.id && (
                <FormulaireAction annoncer action={annulerLiquidation.bind(null, enregistree.id)} libelle="Annuler la liquidation" variante="normal" confirmation="Supprimer l'écriture de liquidation et déverrouiller la période ? À ne faire que si la déclaration n'a pas été déposée ou sera rectifiée.">{null}</FormulaireAction>
              )}
            </div>
          ) : (
            <div className="space-y-2 text-sm">
              <p className="text-discret">Écriture de liquidation proposée (OD au {dateFr(p.periode.fin)}) :</p>
              {d.ecriture.length === 0 ? (
                <p>Aucune écriture nécessaire (aucune TVA sur la période).</p>
              ) : (
                <table className="tableau max-w-2xl">
                  <thead><tr><th>Débit</th><th>Crédit</th><th>Libellé</th><th className="num">Montant</th></tr></thead>
                  <tbody>
                    {d.ecriture.map((l) => (
                      <tr key={l.libelle}><td>{l.compteDebit}</td><td>{l.compteCredit}</td><td>{l.libelle}</td><td className="num">{eur(l.montant)}</td></tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="text-xs text-discret">Le montant à payer reste au crédit du 445710, soldé par le paiement ; un crédit est porté au débit du 445670 et imputé automatiquement sur la déclaration suivante.</p>
              {!terminee ? (
                <p>Liquidation possible après le {dateFr(p.periode.fin)}.</p>
              ) : erreurs.length > 0 ? (
                <p className="text-danger">Corrigez les erreurs signalées ci-dessous avant de liquider.</p>
              ) : peutEcrire ? (
                <FormulaireAction annoncer action={liquiderTva.bind(null, p.formulaire, p.periode.debut, p.periode.fin)} libelle="Liquider la TVA et verrouiller la période" confirmation="Passer l'écriture de liquidation et verrouiller la période de TVA ? (annulable par un administrateur tant que la période suivante n'est pas liquidée)">{null}</FormulaireAction>
              ) : (
                <p className="text-discret">Lecture seule : la liquidation est faite par l&apos;entreprise.</p>
              )}
            </div>
          )}
          {p.formulaire === "CA12" && !enregistree && peutEcrire && (
            <FormulaireAction action={enregistrerAcomptesCA12.bind(null, p.periode.fin)} libelle="Enregistrer les acomptes" variante="normal" className="rounded-md border border-bord p-3">
              <label className="text-sm">
                <span className="etiquette">Acomptes de TVA versés en juillet et décembre (vide : estimation {eur(acomptesEstimes)} d&apos;après l&apos;année précédente)</span>
                <input name="acomptes_verses" inputMode="decimal" defaultValue={acomptesSaisis === null ? "" : acomptesSaisis.toFixed(2)} className="champ max-w-xs" />
              </label>
            </FormulaireAction>
          )}
        </section>

        <TableauDeclaration d={d} />
      </ZoneAnnonces>
    </div>
  );
}
