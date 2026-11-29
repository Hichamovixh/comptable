import Link from "next/link";
import { BoutonImprimer } from "@/components/BoutonImprimer";
import { FormulaireAction } from "@/components/FormulaireAction";
import { contexte } from "@/lib/auth";
import { estimerIS } from "@/lib/calc";
import { bilan, compteDeResultat, type Rubrique, type Solde } from "@/lib/etats";
import { ajouterJours, aujourdhui, dateFr, eur } from "@/lib/format";
import { exerciceCourant } from "@/lib/periodes";
import { constaterIS } from "./actions";

function decaler(d: string, ans: number): string {
  return `${Number(d.slice(0, 4)) + ans}${d.slice(4)}`;
}

function Tableau({ titre, lignes, total }: { titre: string; lignes: Rubrique[]; total?: [string, number] }) {
  return (
    <table className="tableau">
      <thead><tr><th>{titre}</th><th className="num">Montant</th></tr></thead>
      <tbody>
        {lignes.filter((l) => Math.abs(l.montant) >= 0.005).map((l) => (
          <tr key={l.libelle}><td>{l.libelle}</td><td className="num">{eur(l.montant)}</td></tr>
        ))}
        {total && <tr className="font-semibold"><td>{total[0]}</td><td className="num">{eur(total[1])}</td></tr>}
      </tbody>
    </table>
  );
}

export default async function PageEtats(props: PageProps<"/etats">) {
  const sp = await props.searchParams;
  const { supabase, entreprise, peutEcrire } = await contexte();
  const decalage = Math.max(-20, Math.min(0, Number(sp.n ?? 0) || 0));
  const courant = exerciceCourant(entreprise);
  const debut = decaler(courant.debut, decalage);
  const fin = decaler(courant.fin, decalage);
  const jour = aujourdhui();

  const [{ data: sEx, error }, { data: sCumul }, controles] = await Promise.all([
    supabase.rpc("soldes", { p_entreprise: entreprise.id, p_debut: debut, p_fin: fin }),
    supabase.rpc("soldes", { p_entreprise: entreprise.id, p_debut: "1900-01-01", p_fin: fin }),
    Promise.all([
      supabase.from("factures").select("id", { count: "exact", head: true }).eq("entreprise_id", entreprise.id).eq("statut", "brouillon"),
      supabase.from("depenses").select("id", { count: "exact", head: true }).eq("entreprise_id", entreprise.id).gte("date_depense", debut).lte("date_depense", fin).is("justificatif_path", null),
      supabase.from("depenses").select("id", { count: "exact", head: true }).eq("entreprise_id", entreprise.id).lte("date_depense", fin).is("date_paiement", null),
      supabase.from("operations_bancaires").select("id", { count: "exact", head: true }).eq("entreprise_id", entreprise.id).lte("date_operation", fin).eq("statut", "a_traiter"),
      supabase.from("factures").select("id, total_ttc, paiements(montant)").eq("entreprise_id", entreprise.id).eq("statut", "emise").eq("type", "facture").lte("date_echeance", ajouterJours(jour, -90)),
    ]),
  ]);
  if (error) throw new Error(error.message);
  const soldesEx = (sEx ?? []) as Solde[];
  const cr = compteDeResultat(soldesEx);
  const b = bilan((sCumul ?? []) as Solde[], soldesEx);
  const [brouillons, sansJustif, nonPayees, opsATraiter, vieilles] = controles;
  const douteuses = ((vieilles.data ?? []) as { total_ttc: number; paiements: { montant: number }[] }[])
    .filter((f) => Number(f.total_ttc) - f.paiements.reduce((t, p) => t + Number(p.montant), 0) > 0.005).length;
  const isFaite = cr.impot > 0;
  const avantIS = cr.resultat + cr.impot;
  const clos = fin < jour;

  const checklist: { ok: boolean; texte: string; lien?: string }[] = [
    { ok: (brouillons.count ?? 0) === 0, texte: `${brouillons.count ?? 0} facture(s) en brouillon à émettre ou supprimer`, lien: "/factures?filtre=brouillons" },
    { ok: (opsATraiter.count ?? 0) === 0, texte: `${opsATraiter.count ?? 0} opération(s) bancaire(s) non rapprochée(s)`, lien: "/banque" },
    { ok: (sansJustif.count ?? 0) === 0, texte: `${sansJustif.count ?? 0} dépense(s) sans justificatif`, lien: `/depenses?annee=${fin.slice(0, 4)}` },
    { ok: (nonPayees.count ?? 0) === 0, texte: `${nonPayees.count ?? 0} dépense(s) non payée(s) : vérifiez qu'elles sont bien dues`, lien: "/depenses" },
    { ok: douteuses === 0, texte: `${douteuses} facture(s) impayée(s) depuis plus de 90 jours : relancer ou provisionner`, lien: "/factures?filtre=retard" },
    { ok: b.equilibre, texte: b.equilibre ? "Bilan équilibré" : "Bilan déséquilibré : contactez le support" },
    {
      ok: entreprise.regime_fiscal !== "is" || isFaite || avantIS <= 0,
      texte: entreprise.regime_fiscal !== "is" ? "Pas d'IS (impôt sur le revenu)" : isFaite ? `IS comptabilisé : ${eur(cr.impot)}` : `IS à comptabiliser (estimation : ${eur(estimerIS(avantIS))})`,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h1 className="titre">États financiers</h1>
          <p className="text-sm text-discret">Exercice du {dateFr(debut)} au {dateFr(fin)}{clos ? " (clos)" : " (en cours, chiffres provisoires)"}</p>
        </div>
        <Link className="btn no-print" href={`/etats?n=${decalage - 1}`}>← Exercice précédent</Link>
        {decalage < 0 && <Link className="btn no-print" href={`/etats?n=${decalage + 1}`}>Exercice suivant →</Link>}
        <div className="no-print"><BoutonImprimer /></div>
      </div>

      <section className="carte no-print">
        <h2 className="mb-2 font-medium">Préparer la clôture</h2>
        <ul className="space-y-1 text-sm">
          {checklist.map((c) => (
            <li key={c.texte} className={c.ok ? "text-discret" : ""}>
              {c.ok ? "✓" : "⚠"} {c.lien && !c.ok ? <Link href={c.lien} className="text-accent hover:underline">{c.texte}</Link> : c.texte}
            </li>
          ))}
        </ul>
        {peutEcrire && entreprise.regime_fiscal === "is" && !isFaite && avantIS > 0 && (
          <FormulaireAction action={constaterIS.bind(null, debut, fin)} libelle={`Comptabiliser l'IS (${eur(estimerIS(avantIS))})`} variante="normal" confirmation="Comptabiliser l'IS estimé au dernier jour de l'exercice ?">
            <p className="mt-3 text-xs text-discret">Taux PME : 15 % jusqu'à 42 500 €, 25 % au-delà (sous conditions : CA &lt; 10 M€, capital libéré et détenu à 75 % par des personnes physiques). Faites valider le calcul définitif (réintégrations fiscales) par un expert-comptable.</p>
          </FormulaireAction>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="carte space-y-3">
          <h2 className="font-medium">Compte de résultat</h2>
          <Tableau titre="Produits d'exploitation" lignes={cr.produitsExploitation} total={["Total produits", cr.totalProduitsExploitation]} />
          <Tableau titre="Charges d'exploitation" lignes={cr.chargesExploitation} total={["Total charges", cr.totalChargesExploitation]} />
          <Tableau
            titre="Résultat"
            lignes={[
              { libelle: "Résultat d'exploitation", montant: cr.exploitation },
              { libelle: "Résultat financier", montant: cr.financier },
              { libelle: "Résultat exceptionnel", montant: cr.exceptionnel },
              { libelle: "Impôt sur les bénéfices", montant: -cr.impot },
            ]}
            total={["Résultat net", cr.resultat]}
          />
        </section>

        <section className="carte space-y-3">
          <h2 className="font-medium">
            Bilan au {dateFr(fin)}{" "}
            {b.equilibre ? <span className="pastille border-succes text-succes">équilibré</span> : <span className="pastille border-danger text-danger">écart {eur(b.totalActif - b.totalPassif)}</span>}
          </h2>
          <Tableau titre="Actif" lignes={b.actif} total={["Total actif", b.totalActif]} />
          <Tableau titre="Passif" lignes={b.passif} total={["Total passif", b.totalPassif]} />
        </section>
      </div>

      <p className="text-xs text-discret">
        Présentation simplifiée établie à partir de vos écritures. Les comptes annuels officiels (liasse 2033 ou 2050, annexe) doivent être
        établis et déposés selon votre régime ; un expert-comptable peut partir directement de votre FEC.
      </p>
    </div>
  );
}
