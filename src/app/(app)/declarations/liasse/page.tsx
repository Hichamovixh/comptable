import type { Metadata } from "next";
import Link from "next/link";
import { FormulaireAction } from "@/components/FormulaireAction";
import { AvertissementCases, ListeControles, TableauDeclaration } from "@/components/TableauDeclaration";
import { ZoneAnnonces } from "@/components/ZoneAnnonces";
import { contexte } from "@/lib/auth";
import { chargerLiasse, exerciceDecale } from "@/lib/declarations/chargement";
import { NATURES_AJUSTEMENT } from "@/lib/declarations/liasse";
import { aujourdhui, dateFr, eur } from "@/lib/format";
import { ajouterAjustement, enregistrerParametresLiasse, supprimerAjustement } from "../actions";

export const metadata: Metadata = { title: "Liasse fiscale 2033" };

export default async function PageLiasse(props: PageProps<"/declarations/liasse">) {
  const sp = await props.searchParams;
  const { supabase, entreprise, peutEcrire } = await contexte();
  const jour = aujourdhui();
  // Par défaut : dernier exercice terminé (celui dont la liasse est à déposer)
  const courant = exerciceDecale(entreprise, 0, jour);
  const defaut = courant.fin < jour ? 0 : -1;
  const n = Math.max(-20, Math.min(0, Number.isInteger(Number(sp.n)) && sp.n !== undefined ? Number(sp.n) : defaut));
  const ex = exerciceDecale(entreprise, n, jour);
  const c = await chargerLiasse(supabase, entreprise, ex);
  const l = c.liasse;
  const requete = `type=liasse&n=${n}`;

  return (
    <div className="space-y-4">
      <ZoneAnnonces>
        <div className="flex flex-wrap items-center gap-2">
          <div className="mr-auto">
            <h1 className="titre">Liasse fiscale simplifiée</h1>
            <p className="text-sm text-discret">2033-A à D et récapitulatif 2065 · exercice du {dateFr(ex.debut)} au {dateFr(ex.fin)}{ex.fin >= jour ? " (en cours, chiffres provisoires)" : ""}</p>
          </div>
          <Link className="btn" href={`?n=${n - 1}`}>← Exercice précédent</Link>
          {n < 0 && <Link className="btn" href={`?n=${n + 1}`}>Exercice suivant →</Link>}
          <Link className="btn" href={`/imprimer/declarations?${requete}`}>Imprimer</Link>
          <a className="btn" href={`/api/declarations?${requete}`}>Export CSV</a>
        </div>
        <AvertissementCases />
        {entreprise.regime_fiscal !== "is" && (
          <p className="carte text-sm">Entreprise à l&apos;impôt sur le revenu : les tableaux 2033 accompagnent la déclaration 2031 ; le résultat fiscal est imposé chez l&apos;associé et le récapitulatif d&apos;IS ne s&apos;applique pas.</p>
        )}
        <p className="text-xs text-discret">La liasse 2033 concerne le régime réel simplifié (chiffre d&apos;affaires sous les seuils du réel normal) ; au-delà, la liasse 2050 est requise. Faites valider la liasse par votre expert-comptable avant le dépôt (EDI-TDFC).</p>

        <section className="carte space-y-2">
          <h2 className="font-medium">Synthèse</h2>
          <ul className="grid gap-1 text-sm sm:grid-cols-2">
            <li>Résultat comptable : <strong>{eur(l.resultatComptable)}</strong></li>
            <li>Résultat fiscal : <strong>{l.resultatFiscal >= 0 ? `bénéfice ${eur(l.resultatFiscal)}` : `déficit ${eur(-l.resultatFiscal)}`}</strong></li>
            {entreprise.regime_fiscal === "is" && <li>IS dû : <strong>{eur(l.is.total)}</strong> (15 % sur {eur(l.is.baseTauxReduit)}, 25 % sur {eur(l.is.baseTauxNormal)})</li>}
            {entreprise.regime_fiscal === "is" && <li>Solde à payer (2572) : <strong>{eur(l.solde.solde)}</strong>{l.solde.excedent > 0 ? ` — excédent ${eur(l.solde.excedent)}` : ""} · <Link href={`/declarations/is?n=${n}`} className="text-accent hover:underline">acomptes et calendrier</Link></li>}
            <li>Déficits restant à reporter : {eur(l.deficitsFin)}</li>
          </ul>
          <ListeControles controles={l.controles} />
        </section>

        <section className="carte space-y-3" aria-labelledby="saisies">
          <h2 id="saisies" className="font-medium">Réintégrations, déductions et paramètres de l&apos;exercice</h2>
          <p className="text-sm text-discret">
            Automatiques : l&apos;IS comptabilisé (comptes 695) et les amendes et pénalités (6712) sont réintégrés. Ajoutez ici ce que la comptabilité ne permet pas de déduire
            (quote-part non déductible, amortissements excédentaires d&apos;un véhicule de tourisme, taxes non déductibles…). Mémorisé pour cet exercice.
          </p>
          {c.ajustements.length > 0 && (
            <table className="tableau">
              <thead><tr><th>Sens</th><th>Nature</th><th>Libellé</th><th className="num">Montant</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {c.ajustements.map((a) => (
                  <tr key={a.id}>
                    <td>{a.sens === "reintegration" ? "Réintégration" : "Déduction"}</td>
                    <td>{(NATURES_AJUSTEMENT[a.sens] as Record<string, string>)[a.nature] ?? a.nature}</td>
                    <td>{a.libelle}</td>
                    <td className="num">{eur(a.montant)}</td>
                    <td>{peutEcrire && a.id && <FormulaireAction action={supprimerAjustement.bind(null, a.id)} libelle="×" variante="normal" descriptionBouton={`Supprimer « ${a.libelle} »`} confirmation="Supprimer cette saisie ?">{null}</FormulaireAction>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {peutEcrire && (
            <div className="grid gap-3 lg:grid-cols-2">
              <FormulaireAction action={ajouterAjustement.bind(null, n)} libelle="Ajouter" className="rounded-md border border-bord p-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="text-sm sm:col-span-2">
                    <span className="etiquette">Nature</span>
                    <select name="nature_sens" className="champ" defaultValue="reintegration:quote_part" required
                      aria-describedby="aide-nature">
                      {(Object.keys(NATURES_AJUSTEMENT) as (keyof typeof NATURES_AJUSTEMENT)[]).map((sens) => (
                        <optgroup key={sens} label={sens === "reintegration" ? "Réintégrations" : "Déductions"}>
                          {Object.entries(NATURES_AJUSTEMENT[sens]).map(([k, v]) => <option key={k} value={`${sens}:${k}`}>{v}</option>)}
                        </optgroup>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm"><span className="etiquette">Libellé (facultatif)</span><input name="libelle" maxLength={200} className="champ" /></label>
                  <label className="text-sm"><span className="etiquette">Montant</span><input name="montant" inputMode="decimal" required className="champ" /></label>
                </div>
                <p id="aide-nature" className="mt-1 text-xs text-discret">Les amendes déjà comptabilisées en 6712 sont réintégrées automatiquement : ne les saisissez pas deux fois.</p>
              </FormulaireAction>
              <FormulaireAction action={enregistrerParametresLiasse.bind(null, n)} libelle="Enregistrer les paramètres" className="rounded-md border border-bord p-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="flex items-start gap-2 text-sm sm:col-span-2">
                    <input type="checkbox" name="taux_reduit" defaultChecked={c.parametres.tauxReduit} className="mt-1" />
                    <span>Taux réduit de 15 % applicable (CA &lt; 10 M€, capital entièrement libéré et détenu à 75 % au moins par des personnes physiques)</span>
                  </label>
                  <label className="text-sm"><span className="etiquette">Déficits à reporter à l&apos;ouverture</span><input name="deficits_anterieurs" inputMode="decimal" defaultValue={c.parametres.deficitsAnterieurs.toFixed(2)} className="champ" /></label>
                  <label className="text-sm"><span className="etiquette">Crédits d&apos;impôt imputables</span><input name="credits_impot" inputMode="decimal" defaultValue={c.parametres.creditsImpot.toFixed(2)} className="champ" /></label>
                  <label className="text-sm sm:col-span-2"><span className="etiquette">Acomptes d&apos;IS versés (vide : acomptes calculés, {eur(c.acomptes.reduce((t, a) => t + a.montant, 0))})</span><input name="acomptes_is_verses" inputMode="decimal" defaultValue={c.parametres.acomptesVerses === null ? "" : c.parametres.acomptesVerses.toFixed(2)} className="champ" /></label>
                </div>
              </FormulaireAction>
            </div>
          )}
        </section>

        <TableauDeclaration d={l.a} />
        <TableauDeclaration d={l.b} />
        <TableauDeclaration d={l.c} />
        <TableauDeclaration d={l.d} />
        {entreprise.regime_fiscal === "is" && <TableauDeclaration d={l.recap} />}
      </ZoneAnnonces>
    </div>
  );
}
