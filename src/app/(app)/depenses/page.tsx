import { FormDepense } from "@/components/FormDepense";
import { FormulaireAction } from "@/components/FormulaireAction";
import { contexte } from "@/lib/auth";
import { lectureConfiguree } from "@/lib/lecture-justificatif";
import { dateFr, eur } from "@/lib/format";
import type { Compte, Depense } from "@/lib/types";
import { creerDepense, marquerDepensePayee, supprimerDepense } from "./actions";

export default async function PageDepenses(props: PageProps<"/depenses">) {
  const sp = await props.searchParams;
  const { supabase, entreprise, peutEcrire } = await contexte();
  const annee = /^\d{4}$/.test(String(sp.annee ?? "")) ? Number(sp.annee) : new Date().getFullYear();

  const [{ data: d, error }, { data: c }] = await Promise.all([
    supabase
      .from("depenses")
      .select("*")
      .eq("entreprise_id", entreprise.id)
      .gte("date_depense", `${annee}-01-01`)
      .lte("date_depense", `${annee}-12-31`)
      .order("date_depense", { ascending: false }),
    supabase.from("plan_comptes").select("*").eq("usage_depense", true).order("libelle"),
  ]);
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
        <a className="btn" href={`/depenses?annee=${annee - 1}`}>← {annee - 1}</a>
        <a className="btn" href={`/depenses?annee=${annee + 1}`}>{annee + 1} →</a>
      </div>
      {peutEcrire && <FormDepense action={creerDepense} comptes={comptes} franchise={entreprise.regime_tva === "franchise"} lectureAuto={lectureConfiguree()} />}
      <div className="flex flex-wrap gap-4 text-sm">
        <span>Total HT : <strong>{eur(totalHt)}</strong></span>
        <span>TVA : <strong>{eur(totalTva)}</strong></span>
        {sansJustif > 0 && <span className="text-danger">{sansJustif} dépense(s) sans justificatif</span>}
      </div>
      <div className="carte overflow-x-auto">
        <table className="tableau">
          <thead>
            <tr><th>Date</th><th>Fournisseur</th><th>Catégorie</th><th className="num">HT</th><th className="num">TVA</th><th>Payée</th><th>Pièce</th><th /></tr>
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
                  {x.date_paiement ? dateFr(x.date_paiement) : peutEcrire ? (
                    <FormulaireAction action={marquerDepensePayee.bind(null, x.id)} libelle="Payée auj." variante="normal">{null}</FormulaireAction>
                  ) : "Non"}
                </td>
                <td>{x.justificatif_path ? <a className="text-accent hover:underline" href={`/api/justificatif/${x.id}`} target="_blank" rel="noreferrer">Voir</a> : "—"}</td>
                <td className="text-right">
                  {peutEcrire && (
                    <FormulaireAction action={supprimerDepense.bind(null, x.id)} libelle="×" variante="normal" confirmation="Supprimer cette dépense et son justificatif ?">{null}</FormulaireAction>
                  )}
                </td>
              </tr>
            ))}
            {depenses.length === 0 && <tr><td colSpan={8} className="text-discret">Aucune dépense sur {annee}.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
