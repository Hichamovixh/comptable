import Link from "next/link";
import { GraphiqueCA } from "@/components/Graphiques";
import { contexte } from "@/lib/auth";
import { chargerCA, chargerPrevision } from "@/lib/pilotage";
import { estimerIS } from "@/lib/calc";
import { etatFacture, resteDu, type FactureAvecPaiements } from "@/lib/factures";
import { aujourdhui, dateFr, eur } from "@/lib/format";
import { exerciceCourant, prochainesEcheances, trimestre } from "@/lib/periodes";

type Solde = { compte_num: string; debit: number; credit: number };

function somme(soldes: Solde[], prefixe: string, sens: "D" | "C"): number {
  return soldes
    .filter((s) => s.compte_num.startsWith(prefixe))
    .reduce((t, s) => t + (sens === "D" ? Number(s.debit) - Number(s.credit) : Number(s.credit) - Number(s.debit)), 0);
}

function Kpi({ label, valeur, detail, ton }: { label: string; valeur: string; detail?: string; ton?: "danger" | "succes" }) {
  return (
    <div className="carte">
      <p className="etiquette">{label}</p>
      <p className={`text-xl font-semibold tabular-nums ${ton === "danger" ? "text-danger" : ton === "succes" ? "text-succes" : ""}`}>{valeur}</p>
      {detail && <p className="mt-1 text-xs text-discret">{detail}</p>}
    </div>
  );
}

export default async function TableauDeBord() {
  const { supabase, entreprise, peutEcrire } = await contexte();
  const jour = aujourdhui();
  const ex = exerciceCourant(entreprise, jour);
  const t = trimestre(Number(jour.slice(0, 4)), Math.floor((Number(jour.slice(5, 7)) - 1) / 3) + 1);

  const [{ data: sEx }, { data: sTout }, { data: fData }, { count: nbClients }, { data: dData }, { data: tva }, { data: rel }] = await Promise.all([
    supabase.rpc("soldes", { p_entreprise: entreprise.id, p_debut: ex.debut, p_fin: ex.fin }),
    supabase.rpc("soldes", { p_entreprise: entreprise.id, p_debut: "1900-01-01", p_fin: jour }),
    supabase.from("factures").select("*, paiements(montant), avoirs:factures!facture_origine_id(total_ttc, statut), clients(nom, email)").eq("entreprise_id", entreprise.id).eq("statut", "emise").eq("type", "facture"),
    supabase.from("clients").select("id", { count: "exact", head: true }).eq("entreprise_id", entreprise.id),
    supabase.from("devis").select("id, numero, total_ht, date_devis, validite_jours, clients(nom)").eq("entreprise_id", entreprise.id).eq("statut", "envoye").is("facture_id", null).order("date_devis"),
    entreprise.regime_tva === "franchise"
      ? Promise.resolve({ data: [] })
      : supabase.rpc("synthese_tva", { p_entreprise: entreprise.id, p_debut: t.debut, p_fin: t.fin }),
    supabase.rpc("relances_a_faire", { p_entreprise: entreprise.id, p_date: jour }),
  ]);
  const aRelancer = ((rel ?? []) as unknown[]).length;
  const [ca12, prevision] = await Promise.all([chargerCA(supabase, entreprise.id), chargerPrevision(supabase, entreprise, 90)]);
  const evolution = ca12.totalN1 > 0 ? Math.round(((ca12.total12 - ca12.totalN1) / ca12.totalN1) * 100) : null;

  const soldesEx = (sEx ?? []) as Solde[];
  const soldesTout = (sTout ?? []) as Solde[];
  const ca = somme(soldesEx, "70", "C");
  const charges = somme(soldesEx, "6", "D") - somme(soldesEx, "695", "D");
  const resultat = ca + somme(soldesEx, "76", "C") + somme(soldesEx, "77", "C") - charges;
  const is = entreprise.regime_fiscal === "is" ? estimerIS(resultat) : 0;
  const tresorerie = somme(soldesTout, "512", "D") + somme(soldesTout, "53", "D");

  const factures = ((fData ?? []) as FactureAvecPaiements[]).map((f) => ({ f, reste: resteDu(f), etat: etatFacture(f, jour) }));
  const aEncaisser = factures.filter((x) => x.reste > 0);
  const enRetard = aEncaisser.filter((x) => x.etat === "en_retard").sort((a, b) => String(a.f.date_echeance).localeCompare(String(b.f.date_echeance)));
  const totalRetard = enRetard.reduce((s, x) => s + x.reste, 0);
  const devisAttente = (dData ?? []) as unknown as { id: string; numero: string; total_ht: number; clients: { nom: string } | null }[];
  const tvaT = ((tva ?? []) as { sens: string; tva: number }[]).reduce((s, l) => s + (l.sens === "collectee" ? Number(l.tva) : -Number(l.tva)), 0);
  const echeances = prochainesEcheances(entreprise, jour);

  const etapes = [
    { fait: Boolean(entreprise.iban), label: "Ajouter votre IBAN et vos mentions", href: "/parametres" },
    { fait: (nbClients ?? 0) > 0, label: "Créer votre premier client", href: "/clients" },
    { fait: factures.length > 0, label: "Émettre votre première facture", href: "/factures/nouvelle" },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h1 className="titre">{entreprise.raison_sociale}</h1>
          <p className="text-sm text-discret">{ex.libelle} : du {dateFr(ex.debut)} au {dateFr(ex.fin)}</p>
        </div>
        {peutEcrire && (
          <>
            <Link href="/devis/nouveau" className="btn">+ Devis</Link>
            <Link href="/factures/nouvelle" className="btn">+ Facture</Link>
            <Link href="/depenses" className="btn-primaire">+ Dépense</Link>
          </>
        )}
      </div>

      {peutEcrire && aRelancer > 0 && (
        <Link href="/relances" className="carte flex items-center gap-3 border-danger text-sm hover:opacity-90">
          <span aria-hidden className="text-lg">⏰</span>
          <span className="mr-auto"><strong>{aRelancer} facture(s) à relancer</strong> — messages prêts, un clic par client.</span>
          <span className="text-accent" aria-hidden>Relancer →</span>
        </Link>
      )}

      {peutEcrire && etapes.some((e) => !e.fait) && (
        <div className="carte">
          <h2 className="mb-2 font-medium">Pour bien démarrer</h2>
          <ol className="space-y-1 text-sm">
            {etapes.map((e) => (
              <li key={e.label}>
                <span aria-hidden>{e.fait ? "✓ " : "○ "}</span>
                {e.fait ? <span className="text-discret line-through">{e.label}<span className="sr-only"> (fait)</span></span> : <Link href={e.href} className="text-accent hover:underline">{e.label}</Link>}
              </li>
            ))}
          </ol>
          <p className="mt-2 text-xs text-discret">
            Besoin d'un coup de main ? <Link href="/aide#demarrer" className="text-accent hover:underline">Consultez le guide de démarrage</Link>.
          </p>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Chiffre d'affaires HT (exercice)" valeur={eur(ca)} />
        <Kpi label="Charges HT (exercice)" valeur={eur(charges)} />
        <Kpi
          label="Résultat estimé"
          valeur={eur(resultat)}
          ton={resultat < 0 ? "danger" : "succes"}
          detail={entreprise.regime_fiscal === "is" ? `IS estimé : ${eur(is)} (15 % jusqu'à 42 500 €, puis 25 %)` : "Imposé à l'IR du dirigeant"}
        />
        <Kpi label="Trésorerie (compte 512)" valeur={eur(tresorerie)} detail="D'après les encaissements et paiements saisis" />
        <Kpi label="À encaisser" valeur={eur(aEncaisser.reduce((s, x) => s + x.reste, 0))} detail={`${aEncaisser.length} facture(s)`} />
        <Kpi label="En retard" valeur={eur(totalRetard)} ton={totalRetard > 0 ? "danger" : undefined} detail={`${enRetard.length} facture(s)`} />
        {entreprise.regime_tva !== "franchise" && (
          <Kpi label={`TVA nette ${t.libelle}`} valeur={tvaT >= 0 ? eur(tvaT) : `Crédit ${eur(-tvaT)}`} detail="Collectée encaissée − déductible payée" />
        )}
        <Kpi label="Disponible estimé après IS et TVA" valeur={eur(tresorerie - is - Math.max(0, tvaT))} detail="Indicatif" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="carte lg:col-span-2">
          <div className="mb-2 flex flex-wrap items-baseline gap-2">
            <h2 className="mr-auto font-medium">Chiffre d'affaires HT — 12 derniers mois</h2>
            <span className="text-sm tabular-nums">{eur(ca12.total12)}</span>
            {evolution !== null && (
              <span className={`pastille ${evolution >= 0 ? "border-succes text-succes" : "border-danger text-danger"}`}>{evolution >= 0 ? "+" : ""}{evolution} % vs N-1</span>
            )}
          </div>
          <GraphiqueCA mois={ca12.mois} actuel={ca12.actuel} precedent={ca12.precedent} />
        </section>
        <Link href="/tresorerie" className={`carte flex flex-col hover:opacity-90 ${prevision.minimum.solde < 0 ? "border-danger" : ""}`}>
          <h2 className="font-medium">Trésorerie dans 90 jours</h2>
          <p className={`mt-2 text-2xl font-semibold tabular-nums ${prevision.soldeFinal < 0 ? "text-danger" : ""}`}>{eur(prevision.soldeFinal)}</p>
          <p className="text-sm text-discret">aujourd'hui : {eur(prevision.soldeInitial)}</p>
          <p className={`mt-2 text-sm ${prevision.minimum.solde < 0 ? "text-danger" : "text-discret"}`}>
            Point bas : {eur(prevision.minimum.solde)} le {dateFr(prevision.minimum.date)}
          </p>
          <span className="mt-auto pt-3 text-sm text-accent" aria-hidden>Voir la prévision →</span>
        </Link>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="carte">
          <h2 className="mb-2 font-medium">Factures en retard</h2>
          {enRetard.length === 0 ? <p className="text-sm text-discret">Aucune facture en retard.</p> : (
            <table className="tableau">
              <tbody>
                {enRetard.slice(0, 8).map(({ f, reste }) => (
                  <tr key={f.id}>
                    <td><Link href={`/factures/${f.id}`} className="text-accent hover:underline">{f.numero}</Link></td>
                    <td>{f.clients?.nom}</td>
                    <td className="text-danger">échue {dateFr(f.date_echeance)}</td>
                    <td className="num">{eur(reste)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="carte">
          <h2 className="mb-2 font-medium">Devis envoyés en attente</h2>
          {devisAttente.length === 0 ? (
            <p className="text-sm text-discret">
              Aucun devis envoyé en attente de réponse.
              {peutEcrire && <> <Link href="/devis/nouveau" className="text-accent hover:underline">Créer un devis</Link></>}
            </p>
          ) : (
            <table className="tableau">
              <tbody>
                {devisAttente.slice(0, 8).map((d) => (
                  <tr key={d.id}>
                    <td><Link href={`/devis/${d.id}`} className="text-accent hover:underline">{d.numero}</Link></td>
                    <td>{d.clients?.nom}</td>
                    <td className="num">{eur(d.total_ht)} HT</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="carte lg:col-span-2">
          <h2 className="mb-2 font-medium">Prochaines échéances</h2>
          <ul className="grid gap-1 text-sm sm:grid-cols-2">
            {echeances.map((e) => (
              <li key={e.date + e.libelle}><span className="tabular-nums text-discret">{dateFr(e.date)}</span> — {e.libelle}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-discret">Dates indicatives : vérifiez-les dans votre espace professionnel impots.gouv.fr.</p>
        </section>
      </div>
    </div>
  );
}
