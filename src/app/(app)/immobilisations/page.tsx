import { EtatVide } from "@/components/EtatVide";
import { FormulaireAction } from "@/components/FormulaireAction";
import { contexte } from "@/lib/auth";
import { dateFr, eur } from "@/lib/format";
import { chargerImmobilisations } from "@/lib/immobilisations";
import { modifierImmobilisation } from "./actions";

export default async function PageImmobilisations() {
  const { supabase, entreprise, peutEcrire } = await contexte();
  const liste = await chargerImmobilisations(supabase, entreprise);
  const brut = liste.reduce((s, x) => s + x.immo.valeur_ht, 0);
  const vnc = liste.reduce((s, x) => s + x.vnc, 0);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="titre">Immobilisations</h1>
        <p className="text-sm text-discret">
          Achats durables de 500 € HT ou plus (ordinateur, mobilier, véhicule, logiciel) : saisissez-les dans Dépenses avec la catégorie « Immobilisation — … ».
          Ils sont amortis linéairement ; les dotations se comptabilisent à la clôture (page Bilan).
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="carte"><p className="etiquette">Valeur brute</p><p className="text-xl font-semibold tabular-nums">{eur(brut)}</p></div>
        <div className="carte"><p className="etiquette">Amortissements comptabilisés</p><p className="text-xl font-semibold tabular-nums">{eur(brut - vnc)}</p></div>
        <div className="carte"><p className="etiquette">Valeur nette comptable</p><p className="text-xl font-semibold tabular-nums">{eur(vnc)}</p></div>
      </div>
      {liste.length === 0 && (
        <EtatVide
          titre="Aucune immobilisation"
          aide="immobilisations"
          actions={peutEcrire ? [{ href: "/depenses#nouvelle-depense", libelle: "Saisir un achat dans Dépenses", primaire: true }] : []}
        >
          Une immobilisation se crée toute seule quand vous enregistrez une dépense avec une catégorie « Immobilisation — … »
          (ordinateur, logiciel, mobilier, véhicule). Elle apparaît alors ici avec son plan d'amortissement.
        </EtatVide>
      )}
      {liste.map(({ immo, plan, dotations, vnc: v }) => (
        <details key={immo.id} className="carte">
          <summary className="flex cursor-pointer flex-wrap items-center gap-3">
            <span className="mr-auto font-medium">{immo.libelle}</span>
            <span className="text-sm text-discret">mise en service le {dateFr(immo.mise_en_service)} · {immo.duree_mois / 12} an(s)</span>
            <span className="num">{eur(immo.valeur_ht)}</span>
            <span className="pastille">VNC {eur(v)}</span>
          </summary>
          <div className="mt-3 space-y-3">
            <table className="tableau">
              <thead><tr><th>Exercice</th><th className="num">Dotation</th><th className="num">Cumul</th><th className="num">Valeur nette</th><th>État</th></tr></thead>
              <tbody>
                {plan.map((l) => {
                  const passee = dotations.find((d) => d.exercice_fin === l.exercice.fin);
                  return (
                    <tr key={l.exercice.fin}>
                      <td>{dateFr(l.exercice.debut)} → {dateFr(l.exercice.fin)}</td>
                      <td className="num">{eur(passee?.montant ?? l.dotation)}</td>
                      <td className="num">{eur(l.cumul)}</td>
                      <td className="num">{eur(l.vnc)}</td>
                      <td>{passee ? <span className="pastille border-succes text-succes">comptabilisée</span> : <span className="text-xs text-discret">prévue</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {peutEcrire && dotations.length === 0 && (
              <FormulaireAction action={modifierImmobilisation.bind(null, immo.id)} libelle="Enregistrer" variante="normal" className="flex flex-wrap items-end gap-2" descriptionBouton={`Enregistrer l'immobilisation ${immo.libelle}`}>
                <label className="text-sm"><span className="etiquette">Libellé</span><input name="libelle" defaultValue={immo.libelle} className="champ" /></label>
                <label className="text-sm"><span className="etiquette">Durée (années)</span><input name="duree_annees" type="number" min={1} max={50} step="0.5" defaultValue={immo.duree_mois / 12} className="champ w-24" /></label>
              </FormulaireAction>
            )}
          </div>
        </details>
      ))}
      <p className="text-xs text-discret">Durées d'usage courantes : matériel informatique 3 ans, logiciels 1 à 3 ans, mobilier 10 ans, véhicule 5 ans.</p>
    </div>
  );
}
