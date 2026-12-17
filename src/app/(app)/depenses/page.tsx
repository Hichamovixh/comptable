import Link from "next/link";
import { FormDepense } from "@/components/FormDepense";
import { EtatVide } from "@/components/EtatVide";
import { FormulaireAction } from "@/components/FormulaireAction";
import { JoindreJustificatif } from "@/components/JoindreJustificatif";
import { contexte } from "@/lib/auth";
import { comptesActifs, nomCompte } from "@/lib/banque/comptes";
import { listerComptesBancaires } from "@/lib/banque/requetes";
import { lectureConfiguree } from "@/lib/lecture-justificatif";
import { dateFr, eur } from "@/lib/format";
import type { Compte, Depense } from "@/lib/types";
import { creerDepense, joindreJustificatif, marquerDepensePayee, supprimerDepense } from "./actions";

export default async function PageDepenses(props: PageProps<"/depenses">) {
  const sp = await props.searchParams;
  const { supabase, entreprise, peutEcrire } = await contexte();
  const annee = /^\d{4}$/.test(String(sp.annee ?? "")) ? Number(sp.annee) : new Date().getFullYear();

  const [{ data: d, error }, { data: c }, comptesBancaires] = await Promise.all([
    supabase
      .from("depenses")
      .select("*")
      .eq("entreprise_id", entreprise.id)
      .gte("date_depense", `${annee}-01-01`)
      .lte("date_depense", `${annee}-12-31`)
      .order("date_depense", { ascending: false }),
    supabase.from("plan_comptes").select("*").eq("usage_depense", true).order("libelle"),
    listerComptesBancaires(supabase, entreprise.id),
  ]);
  const nomBanque = new Map(comptesBancaires.map((x) => [x.id, nomCompte(x)]));
  if (error) throw new Error(error.message);
  const depenses = (d ?? []) as Depense[];
  const comptes = (c ?? []) as Compte[];
  const libelleCompte = new Map(comptes.map((x) => [x.numero, x.libelle]));
  const totalHt = depenses.reduce((s, x) => s + Number(x.montant_ht), 0);
  const totalTva = depenses.reduce((s, x) => s + Number(x.montant_tva), 0);
  const sansJustif = depenses.filter((x) => !x.justificatif_path).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="titre mr-auto">Dépenses {annee}</h1>
        <Link className="btn" href={`/depenses?annee=${annee - 1}`} aria-label={`Dépenses ${annee - 1}`}>← {annee - 1}</Link>
        <Link className="btn" href={`/depenses?annee=${annee + 1}`} aria-label={`Dépenses ${annee + 1}`}>{annee + 1} →</Link>
      </div>
      {peutEcrire && (
        <section id="nouvelle-depense" aria-label="Nouvelle dépense">
          <FormDepense action={creerDepense} comptes={comptes} franchise={entreprise.regime_tva === "franchise"} lectureAuto={lectureConfiguree()} comptesBancaires={comptesActifs(comptesBancaires)} />
        </section>
      )}
      {depenses.length === 0 ? (
        <EtatVide
          titre={`Aucune dépense en ${annee}`}
          aide="depenses"
          actions={peutEcrire ? [{ href: "/banque", libelle: "Importer un relevé bancaire" }] : []}
        >
          {peutEcrire
            ? "Saisissez vos achats avec le formulaire ci-dessus (facture fournisseur, ticket, abonnement…) en joignant le justificatif. Autre solution : importez votre relevé dans Banque et créez chaque dépense en un clic depuis l'opération."
            : "Les dépenses saisies pour cette année apparaîtront ici."}
        </EtatVide>
      ) : (
        <>
          <div className="flex flex-wrap gap-4 text-sm">
            <span>Total HT : <strong>{eur(totalHt)}</strong></span>
            <span>TVA : <strong>{eur(totalTva)}</strong></span>
            {sansJustif > 0 && (
              <span className="text-danger">
                {sansJustif} dépense(s) sans justificatif{peutEcrire && " : bouton « Joindre » dans la colonne Justificatif (possible même après la clôture)"}
              </span>
            )}
          </div>
          <div className="carte overflow-x-auto">
            <table className="tableau">
              <thead>
                <tr><th>Date</th><th>Fournisseur</th><th>Catégorie</th><th className="num">HT</th><th className="num">TVA</th><th>Payée</th><th>Justificatif</th><th><span className="sr-only">Actions</span></th></tr>
              </thead>
              <tbody>
                {depenses.map((x) => (
                  <tr key={x.id}>
                    <td>{dateFr(x.date_depense)}</td>
                    <td>{x.fournisseur}<div className="text-xs text-discret">{x.libelle}</div></td>
                    <td className="text-xs">{libelleCompte.get(x.compte) ?? x.compte}</td>
                    <td className="num">{eur(x.montant_ht)}</td>
                    <td className="num">{eur(x.montant_tva)}</td>
                    <td>
                      {x.date_paiement ? (
                        <>
                          {dateFr(x.date_paiement)}
                          {comptesBancaires.length > 1 && x.compte_bancaire_id && <span className="block text-xs text-discret">{nomBanque.get(x.compte_bancaire_id)}</span>}
                        </>
                      ) : peutEcrire ? (
                        <FormulaireAction action={marquerDepensePayee.bind(null, x.id)} libelle="Payée aujourd'hui" variante="normal" descriptionBouton={`Marquer la dépense ${x.fournisseur} comme payée aujourd'hui`}>{null}</FormulaireAction>
                      ) : "Non"}
                    </td>
                    <td>{x.justificatif_path ? <a className="text-accent hover:underline" href={`/api/justificatif/${x.id}`} target="_blank" rel="noreferrer" aria-label={`Voir le justificatif de ${x.fournisseur} (nouvel onglet)`}>Voir</a> : peutEcrire ? <JoindreJustificatif action={joindreJustificatif.bind(null, x.id)} fournisseur={x.fournisseur} /> : <span className="text-danger" title="Aucun justificatif">Manquant</span>}</td>
                    <td className="text-right">
                      {peutEcrire && (
                        <FormulaireAction action={supprimerDepense.bind(null, x.id)} libelle="×" variante="normal" confirmation={`Supprimer la dépense « ${x.fournisseur} » et son justificatif ? Cette action est définitive.`} descriptionBouton={`Supprimer la dépense ${x.fournisseur}`}>{null}</FormulaireAction>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
