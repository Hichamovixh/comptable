import Link from "next/link";
import { BoutonImprimer } from "@/components/BoutonImprimer";
import { FormulaireAction } from "@/components/FormulaireAction";
import { ZoneAnnonces } from "@/components/ZoneAnnonces";
import { contexte } from "@/lib/auth";
import { estimerIS } from "@/lib/calc";
import { bilan, compteDeResultat, type Rubrique, type Solde } from "@/lib/etats";
import { ajouterJours, aujourdhui, dateFr, eur, jourParis } from "@/lib/format";
import { totalAvoirs, type AvoirLie } from "@/lib/factures";
import { exerciceCourant } from "@/lib/periodes";
import { annulerDotations, comptabiliserDotations } from "../immobilisations/actions";
import { chargerImmobilisations, dotationsAPasser } from "@/lib/immobilisations";
import { affecterResultat, annulerAffectation, cloturerExercice, constaterIS, rouvrirExercice } from "./actions";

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
  const { supabase, entreprise, peutEcrire, estAdmin } = await contexte();
  const decalage = Math.max(-20, Math.min(0, Number(sp.n ?? 0) || 0));
  const courant = exerciceCourant(entreprise);
  const debut = decaler(courant.debut, decalage);
  const fin = decaler(courant.fin, decalage);
  const jour = aujourdhui();

  type Cloture = { id: string; debut: string; fin: string; resultat: number; cloture_le: string; affecte_le: string | null; reserve_legale: number | null; dividendes: number | null; report_a_nouveau: number | null };
  const { data: cl } = await supabase.from("clotures").select("*").eq("entreprise_id", entreprise.id).order("fin", { ascending: false });
  const clotures = (cl ?? []) as Cloture[];
  const cloture = clotures.find((c) => c.fin === fin) ?? null;
  const derniere = clotures[0] ?? null;

  const [{ data: sEx, error }, { data: sCumul }, controles] = await Promise.all([
    supabase.rpc("soldes", { p_entreprise: entreprise.id, p_debut: debut, p_fin: fin }),
    supabase.rpc("soldes", { p_entreprise: entreprise.id, p_debut: "1900-01-01", p_fin: fin }),
    Promise.all([
      supabase.from("factures").select("id", { count: "exact", head: true }).eq("entreprise_id", entreprise.id).eq("statut", "brouillon"),
      supabase.from("depenses").select("id", { count: "exact", head: true }).eq("entreprise_id", entreprise.id).gte("date_depense", debut).lte("date_depense", fin).is("justificatif_path", null),
      supabase.from("depenses").select("id", { count: "exact", head: true }).eq("entreprise_id", entreprise.id).lte("date_depense", fin).is("date_paiement", null),
      supabase.from("operations_bancaires").select("id", { count: "exact", head: true }).eq("entreprise_id", entreprise.id).lte("date_operation", fin).eq("statut", "a_traiter"),
      supabase.from("factures").select("id, total_ttc, paiements(montant), avoirs:factures!facture_origine_id(total_ttc, statut)").eq("entreprise_id", entreprise.id).eq("statut", "emise").eq("type", "facture").lte("date_echeance", ajouterJours(jour, -90)),
    ]),
  ]);
  if (error) throw new Error(error.message);
  const soldesEx = (sEx ?? []) as Solde[];
  const cr = compteDeResultat(soldesEx);
  const b = bilan((sCumul ?? []) as Solde[], soldesEx);
  const [brouillons, sansJustif, nonPayees, opsATraiter, vieilles] = controles;
  const douteuses = ((vieilles.data ?? []) as { total_ttc: number; paiements: { montant: number }[]; avoirs: AvoirLie[] | null }[])
    .filter((f) => Number(f.total_ttc) - f.paiements.reduce((t, p) => t + Number(p.montant), 0) - totalAvoirs(f.avoirs) > 0.005).length;
  const isFaite = cr.impot > 0;
  const avantIS = cr.resultat + cr.impot;
  const clos = fin < jour;
  const immos = await chargerImmobilisations(supabase, entreprise);
  const aPasser = dotationsAPasser(immos, fin);
  const totalAPasser = aPasser.reduce((t, x) => t + x.montant, 0);
  const dejaPassees = immos.some((x) => x.dotations.some((d) => d.exercice_fin === fin));
  const reserveActuelle = ((sCumul ?? []) as Solde[]).filter((x) => x.compte_num.startsWith("1061")).reduce((t, x) => t + Number(x.credit) - Number(x.debit), 0);
  const plafondReserve = Math.max(0, Number(entreprise.capital) * 0.1 - reserveActuelle);
  const resultatClos = cloture ? Number(cloture.resultat) : 0;
  const reserveProposee = resultatClos > 0 ? Math.round(Math.min(resultatClos * 0.05, plafondReserve) * 100) / 100 : 0;

  const checklist: { ok: boolean; texte: string; lien?: string }[] = [
    { ok: (brouillons.count ?? 0) === 0, texte: `${brouillons.count ?? 0} facture(s) en brouillon à émettre ou supprimer`, lien: "/factures?filtre=brouillons" },
    { ok: (opsATraiter.count ?? 0) === 0, texte: `${opsATraiter.count ?? 0} opération(s) bancaire(s) non rapprochée(s)`, lien: "/banque" },
    { ok: (sansJustif.count ?? 0) === 0, texte: `${sansJustif.count ?? 0} dépense(s) sans justificatif`, lien: `/depenses?annee=${fin.slice(0, 4)}` },
    { ok: (nonPayees.count ?? 0) === 0, texte: `${nonPayees.count ?? 0} dépense(s) non payée(s) : vérifiez qu'elles sont bien dues`, lien: "/depenses" },
    { ok: douteuses === 0, texte: `${douteuses} facture(s) impayée(s) depuis plus de 90 jours : relancer ou provisionner`, lien: "/factures?filtre=retard" },
    {
      ok: aPasser.length === 0,
      texte: aPasser.length ? `Dotations aux amortissements à comptabiliser : ${eur(totalAPasser)} (${aPasser.length} immobilisation(s))` : "Amortissements à jour",
    },
    { ok: b.equilibre, texte: b.equilibre ? "Bilan équilibré" : "Bilan déséquilibré : contactez le support" },
    {
      ok: entreprise.regime_fiscal !== "is" || isFaite || avantIS <= 0 || Boolean(cloture),
      texte: entreprise.regime_fiscal !== "is" ? "Pas d'IS (impôt sur le revenu)" : isFaite ? `IS comptabilisé : ${eur(cr.impot)}` : `IS à comptabiliser (estimation : ${eur(estimerIS(avantIS))})`,
    },
  ];

  return (
    <div className="space-y-5">
      <ZoneAnnonces>
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h1 className="titre">États financiers</h1>
          <p className="text-sm text-discret">Exercice du {dateFr(debut)} au {dateFr(fin)}{clos ? " (clos)" : " (en cours, chiffres provisoires)"}</p>
        </div>
        <Link className="btn no-print" href={`/etats?n=${decalage - 1}`}>← Exercice précédent</Link>
        {decalage < 0 && <Link className="btn no-print" href={`/etats?n=${decalage + 1}`}>Exercice suivant →</Link>}
        {estAdmin && peutEcrire && <Link className="btn no-print" href="/etats/reprise">Reprise N-1</Link>}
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
        {peutEcrire && !cloture && (aPasser.length > 0 || dejaPassees) && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {aPasser.length > 0 && (
              <FormulaireAction annoncer action={comptabiliserDotations.bind(null, fin)} libelle={`Comptabiliser les dotations (${eur(totalAPasser)})`} variante="normal" confirmation="Enregistrer les dotations aux amortissements de l'exercice ? (avant l'IS)">{null}</FormulaireAction>
            )}
            {dejaPassees && (
              <FormulaireAction annoncer action={annulerDotations.bind(null, fin)} libelle="Annuler les dotations" variante="normal" confirmation="Supprimer les dotations de cet exercice ?">{null}</FormulaireAction>
            )}
          </div>
        )}
        {peutEcrire && entreprise.regime_fiscal === "is" && !isFaite && avantIS > 0 && (
          <FormulaireAction annoncer action={constaterIS.bind(null, debut, fin)} libelle={`Comptabiliser l'IS (${eur(estimerIS(avantIS))})`} variante="normal" confirmation="Comptabiliser l'IS estimé au dernier jour de l'exercice ?">
            <p className="mt-3 text-xs text-discret">Taux PME : 15 % jusqu'à 42 500 €, 25 % au-delà (sous conditions : CA &lt; 10 M€, capital libéré et détenu à 75 % par des personnes physiques). Faites valider le calcul définitif (réintégrations fiscales) par un expert-comptable.</p>
          </FormulaireAction>
        )}
      </section>

      <section className="carte no-print space-y-3">
        <h2 className="font-medium">Clôture de l'exercice</h2>
        {cloture ? (
          <>
            <p className="text-sm">
              <span className="pastille border-succes text-succes">Clôturé</span> le {dateFr(jourParis(cloture.cloture_le))} —
              résultat <strong>{eur(cloture.resultat)}</strong>. Les opérations datées de cet exercice ne sont plus modifiables.
              L'export FEC de l'exercice suivant reprend automatiquement les soldes d'ouverture (à-nouveaux).
            </p>
            {cloture.affecte_le ? (
              <div className="text-sm">
                <p>
                  Résultat affecté le {dateFr(cloture.affecte_le)} : réserve légale {eur(cloture.reserve_legale ?? 0)},
                  dividendes {eur(cloture.dividendes ?? 0)}, report à nouveau {eur(cloture.report_a_nouveau ?? 0)}.
                </p>
                {Number(cloture.dividendes) > 0 && (
                  <p className="text-xs text-discret">Lors du versement des dividendes, rapprochez le virement dans Banque → « Paiement de dividendes ».</p>
                )}
                {estAdmin && peutEcrire && (
                  <FormulaireAction annoncer action={annulerAffectation.bind(null, cloture.id)} libelle="Annuler l'affectation" variante="normal" confirmation="Supprimer les écritures d'affectation ?">{null}</FormulaireAction>
                )}
              </div>
            ) : estAdmin && peutEcrire && Math.abs(resultatClos) >= 0.01 ? (
              <FormulaireAction annoncer action={affecterResultat.bind(null, cloture.id)} libelle="Enregistrer l'affectation" className="rounded-md border border-bord p-3">
                <p className="mb-2 text-sm">
                  <strong>Affectation du résultat</strong> (décision de l'associé unique ou de l'assemblée, dans les 6 mois suivant la clôture).
                  {resultatClos > 0
                    ? ` Réserve légale : 5 % du bénéfice jusqu'à atteindre 10 % du capital (reste ${eur(plafondReserve)}).`
                    : " Une perte est reportée à nouveau."}
                </p>
                <div className="grid gap-2 sm:grid-cols-4">
                  <label className="text-sm"><span className="etiquette">Date de la décision</span><input name="date_decision" type="date" defaultValue={jour > fin ? jour : ""} className="champ" required /></label>
                  <label className="text-sm"><span className="etiquette">Réserve légale</span><input name="reserve_legale" inputMode="decimal" defaultValue={reserveProposee.toFixed(2)} className="champ" readOnly={resultatClos <= 0} /></label>
                  <label className="text-sm"><span className="etiquette">Dividendes</span><input name="dividendes" inputMode="decimal" defaultValue={resultatClos > 0 ? (resultatClos - reserveProposee).toFixed(2) : "0.00"} className="champ" readOnly={resultatClos <= 0} /></label>
                  <label className="text-sm"><span className="etiquette">Report à nouveau</span><input name="report" inputMode="decimal" defaultValue={resultatClos > 0 ? "0.00" : resultatClos.toFixed(2)} className="champ" /></label>
                </div>
                <p className="mt-1 text-xs text-discret">Total à répartir : {eur(resultatClos)}. Dividendes taxés au prélèvement forfaitaire (31,4 % en 2026), à verser dans les 9 mois.</p>
              </FormulaireAction>
            ) : null}
            {estAdmin && peutEcrire && derniere?.id === cloture.id && !cloture.affecte_le && (
              <FormulaireAction annoncer action={rouvrirExercice} libelle="Rouvrir l'exercice" variante="normal" confirmation="Rouvrir l'exercice ? À ne faire qu'avant le dépôt des comptes et de la liasse.">{null}</FormulaireAction>
            )}
          </>
        ) : clos ? (
          <>
            <p className="text-sm text-discret">
              L'exercice est terminé. Une fois la checklist ci-dessus traitée (et l'IS comptabilisé), clôturez-le : il deviendra non modifiable
              et ses soldes seront repris à l'ouverture de l'exercice suivant.
            </p>
            {estAdmin && peutEcrire && (
              <FormulaireAction annoncer action={cloturerExercice.bind(null, debut, fin)} libelle="Clôturer l'exercice" confirmation="Clôturer l'exercice ? Les opérations de cette période ne pourront plus être modifiées (réouverture possible par un administrateur avant affectation).">{null}</FormulaireAction>
            )}
          </>
        ) : (
          <p className="text-sm text-discret">Clôture possible après le {dateFr(fin)}.</p>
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
      </ZoneAnnonces>
    </div>
  );
}
