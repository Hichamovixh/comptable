import { FormulaireAction } from "@/components/FormulaireAction";
import { contexte } from "@/lib/auth";
import { compteParDefaut } from "@/lib/banque/comptes";
import { listerComptesBancaires } from "@/lib/banque/requetes";
import { dateFr, eur } from "@/lib/format";
import { exerciceCourant, lirePeriode } from "@/lib/periodes";
import type { Compte, Ecriture } from "@/lib/types";
import { creerOD, supprimerOD } from "./actions";

type Solde = { compte_num: string; debit: number; credit: number };

const MODELES: { label: string; journal: string; debit: string; credit: string }[] = [
  { label: "Apport en capital", journal: "BQ", debit: "512000", credit: "101300" },
  { label: "Apport en compte courant d'associé", journal: "BQ", debit: "512000", credit: "455000" },
  { label: "Remboursement compte courant", journal: "BQ", debit: "455000", credit: "512000" },
  { label: "Imputation TVA déductible sur collectée", journal: "OD", debit: "445710", credit: "445660" },
  { label: "Paiement de la TVA due", journal: "BQ", debit: "445710", credit: "512000" },
  { label: "Paiement IS", journal: "BQ", debit: "444000", credit: "512000" },
  { label: "Constatation IS de l'exercice", journal: "OD", debit: "695000", credit: "444000" },
  { label: "Paiement des dividendes votés", journal: "BQ", debit: "457000", credit: "512000" },
  { label: "Frais bancaires", journal: "BQ", debit: "627000", credit: "512000" },
  { label: "Intérêts reçus", journal: "BQ", debit: "512000", credit: "768000" },
];

export default async function PageJournal(props: PageProps<"/journal">) {
  const sp = await props.searchParams;
  const { supabase, entreprise, peutEcrire } = await contexte();
  const periode = lirePeriode(sp, exerciceCourant(entreprise));

  const [{ data: e, error }, { data: s }, { data: c }, { data: od }, comptesBancaires] = await Promise.all([
    supabase
      .from("ecritures")
      .select("*")
      .eq("entreprise_id", entreprise.id)
      .gte("date_ecriture", periode.debut)
      .lte("date_ecriture", periode.fin)
      .order("date_ecriture")
      .order("journal_code")
      .order("piece_ref")
      .order("ordre")
      .limit(2000),
    supabase.rpc("soldes", { p_entreprise: entreprise.id, p_debut: periode.debut, p_fin: periode.fin }),
    supabase.from("plan_comptes").select("*").order("numero"),
    supabase.from("ecritures_od").select("id").eq("entreprise_id", entreprise.id),
    listerComptesBancaires(supabase, entreprise.id),
  ]);
  if (error) throw new Error(error.message);
  const ecritures = (e ?? []) as Ecriture[];
  const soldes = (s ?? []) as Solde[];
  // Comptes 512xxx : libellé du compte bancaire de l'entreprise (le plan comptable est partagé)
  const banques = new Map(comptesBancaires.map((x) => [x.compte_num, x]));
  const planComptes = ((c ?? []) as Compte[]).map((x) => {
    const b = banques.get(x.numero);
    return b ? { ...x, libelle: `Banque — ${b.libelle}${b.archive ? " (archivé)" : ""}` } : x;
  });
  const lib = new Map(planComptes.map((x) => [x.numero, x.libelle]));
  // Saisie : seuls les comptes bancaires actifs de l'entreprise sont proposés en 512xxx
  const comptes = planComptes.filter((x) => !/^512/.test(x.numero) || (banques.has(x.numero) && !banques.get(x.numero)?.archive));
  const compteBanqueDefaut = compteParDefaut(comptesBancaires)?.compte_num ?? "512000";
  const idsOD = new Set(((od ?? []) as { id: string }[]).map((x) => x.id));
  const totD = soldes.reduce((a, x) => a + Number(x.debit), 0);
  const totC = soldes.reduce((a, x) => a + Number(x.credit), 0);
  const equilibre = Math.abs(totD - totC) < 0.005;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <h1 className="titre mr-auto">Comptabilité</h1>
        <form className="flex flex-wrap items-end gap-2" aria-label="Période affichée">
          <div><label className="etiquette" htmlFor="debut">Du</label><input id="debut" name="debut" type="date" defaultValue={periode.debut} className="champ" /></div>
          <div><label className="etiquette" htmlFor="fin">Au</label><input id="fin" name="fin" type="date" defaultValue={periode.fin} className="champ" /></div>
          <button className="btn" type="submit">Afficher</button>
        </form>
        <a className="btn-primaire" href={`/api/fec?debut=${periode.debut}&fin=${periode.fin}`} title="Fichier des écritures comptables de la période affichée, à transmettre à votre expert-comptable">Exporter le FEC</a>
      </div>

      <section className="carte overflow-x-auto">
        <h2 className="mb-2 font-medium">
          Balance {equilibre ? <span className="pastille border-succes text-succes">équilibrée</span> : <span className="pastille border-danger text-danger">déséquilibrée</span>}
        </h2>
        <table className="tableau">
          <thead><tr><th>Compte</th><th>Libellé</th><th className="num">Débit</th><th className="num">Crédit</th><th className="num">Solde</th></tr></thead>
          <tbody>
            {soldes.map((x) => {
              const solde = Number(x.debit) - Number(x.credit);
              return (
                <tr key={x.compte_num}>
                  <td>{x.compte_num}</td>
                  <td>{lib.get(x.compte_num) ?? ""}</td>
                  <td className="num">{eur(x.debit)}</td>
                  <td className="num">{eur(x.credit)}</td>
                  <td className="num">{eur(Math.abs(solde))} {solde >= 0 ? "D" : "C"}</td>
                </tr>
              );
            })}
            {soldes.length === 0 && <tr><td colSpan={5} className="text-discret">Aucune écriture sur cette période : elles sont créées automatiquement par vos factures, dépenses et opérations bancaires.</td></tr>}
            <tr className="font-semibold"><td colSpan={2}>Total</td><td className="num">{eur(totD)}</td><td className="num">{eur(totC)}</td><td /></tr>
          </tbody>
        </table>
      </section>

      {peutEcrire && (
        <details className="carte">
          <summary className="cursor-pointer font-medium">Saisir une opération diverse (capital, compte courant, IS, TVA payée…)</summary>
          <p className="mt-2 text-xs text-discret">
            Modèles : {MODELES.map((m) => `${m.label} (${m.debit} / ${m.credit})`).join(" · ")}
          </p>
          <FormulaireAction action={creerOD} className="mt-3" libelle="Enregistrer l'écriture">
            <div className="grid gap-3 sm:grid-cols-6">
              <div>
                <label className="etiquette" htmlFor="journal">Journal</label>
                <select id="journal" name="journal" className="champ" defaultValue="OD">
                  <option value="OD">OD</option><option value="BQ">Banque</option><option value="AN">À-nouveaux</option>
                </select>
              </div>
              <div><label className="etiquette" htmlFor="date_ecriture">Date</label><input id="date_ecriture" name="date_ecriture" type="date" className="champ" required /></div>
              <div className="sm:col-span-2"><label className="etiquette" htmlFor="libelle">Libellé</label><input id="libelle" name="libelle" className="champ" required /></div>
              <div><label className="etiquette" htmlFor="montant">Montant</label><input id="montant" name="montant" inputMode="decimal" className="champ" required /></div>
              <div><label className="etiquette" htmlFor="piece_ref">Pièce</label><input id="piece_ref" name="piece_ref" className="champ" /></div>
              {(["compte_debit", "compte_credit"] as const).map((n) => (
                <div key={n} className="sm:col-span-3">
                  <label className="etiquette" htmlFor={n}>{n === "compte_debit" ? "Compte débité" : "Compte crédité"}</label>
                  <select id={n} name={n} className="champ" defaultValue={n === "compte_debit" ? compteBanqueDefaut : "101300"}>
                    {comptes.map((x) => <option key={x.numero} value={x.numero}>{x.numero} — {x.libelle}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </FormulaireAction>
        </details>
      )}

      <section className="carte overflow-x-auto">
        <h2 className="mb-2 font-medium">Journal ({ecritures.length} lignes)</h2>
        <table className="tableau">
          <thead><tr><th>Date</th><th><abbr title="Journal">Jnl</abbr></th><th>Pièce</th><th>Compte</th><th>Libellé</th><th className="num">Débit</th><th className="num">Crédit</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {ecritures.map((x, i) => (
              <tr key={`${x.source_id}-${x.ordre}-${i}`}>
                <td>{dateFr(x.date_ecriture)}</td>
                <td>{x.journal_code}</td>
                <td>{x.piece_ref}</td>
                <td>{x.compte_num}{x.aux_num && <span className="text-xs text-discret"> {x.aux_num}</span>}</td>
                <td>{x.libelle}</td>
                <td className="num">{Number(x.debit) ? eur(x.debit) : ""}</td>
                <td className="num">{Number(x.credit) ? eur(x.credit) : ""}</td>
                <td>
                  {/* Affectation du résultat et dotations : annulées depuis États financiers (contrôle en base) */}
                  {peutEcrire && x.ordre === 1 && idsOD.has(x.source_id) && !/^(AFF|AMO|VIR)-/.test(x.piece_ref ?? "") && (
                    <FormulaireAction action={supprimerOD.bind(null, x.source_id)} libelle="×" variante="normal" confirmation="Supprimer cette opération diverse et ses écritures ?" descriptionBouton={`Supprimer l'opération diverse ${x.libelle}`}>{null}</FormulaireAction>
                  )}
                </td>
              </tr>
            ))}
            {ecritures.length === 0 && <tr><td colSpan={8} className="text-discret">Aucune écriture du {dateFr(periode.debut)} au {dateFr(periode.fin)}.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
