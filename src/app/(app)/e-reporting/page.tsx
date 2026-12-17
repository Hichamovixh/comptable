import type { Metadata } from "next";
import Link from "next/link";
import { FormulaireAction } from "@/components/FormulaireAction";
import { contexte } from "@/lib/auth";
import { calculer } from "@/lib/ereporting/calcul";
import { ajouterJoursER, dateLimite, periodesEntre, type PeriodeER } from "@/lib/ereporting/periodes";
import { DEBUT_OBLIGATION_PME, DELAI_TRANSMISSION_JOURS, FREQUENCES, FREQUENCES_PAR_DEFAUT, LIBELLES_FLUX, LIBELLES_FREQUENCE, type FluxEReporting } from "@/lib/ereporting/regles";
import { chargerSources, declarant, frequences, type EntrepriseER, type ParametresER } from "@/lib/ereporting/service";
import { aujourdhui, dateFr, eur } from "@/lib/format";
import { configurationPA } from "@/lib/pa";
import { LIBELLES_STATUT_EREPORTING } from "@/lib/pa/types";
import { enregistrerParametresER, qualifierAchat, retirerAchat, transmettrePeriode } from "./actions";
import { COULEURS_STATUT_ER } from "./libelles";

export const metadata: Metadata = { title: "E-reporting" };

type DerniereDeclaration = { flux: FluxEReporting; debut: string; version: number; statut: string; nb_operations: number; montant_ht: number; montant_tva: number };
type AchatQualifie = { depense_id: string; origine: string; pays: string; fournisseur_tva: string; depenses: { date_depense: string; fournisseur: string; montant_ht: number } | null };
type DepenseLigne = { id: string; date_depense: string; fournisseur: string; montant_ht: number };

/** Fenêtre affichée : les quatre derniers mois civils (périodes en cours comprises). */
function fenetre(jour: string): { debut: string; fin: string } {
  const d = new Date(`${jour.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 3);
  return { debut: d.toISOString().slice(0, 10), fin: jour };
}

export default async function PageEReporting() {
  const { supabase, entreprise, peutEcrire, estAdmin } = await contexte();
  const e = entreprise as unknown as EntrepriseER;
  const jour = aujourdhui();
  const f = fenetre(jour);

  const [{ data: p }, { data: pa }, { data: decl, error: eDecl }, { data: achatsData }, { data: depensesData }] = await Promise.all([
    supabase.from("ereporting_parametres").select("active, debut, frequence_transactions, frequence_paiements").eq("entreprise_id", e.id).maybeSingle(),
    supabase.from("pa_parametres").select("active").eq("entreprise_id", e.id).maybeSingle(),
    supabase
      .from("ereporting_declarations")
      .select("flux, debut, version, statut, nb_operations, montant_ht, montant_tva")
      .eq("entreprise_id", e.id)
      .gte("debut", ajouterJoursER(f.debut, -92))
      .order("version", { ascending: false }),
    supabase
      .from("ereporting_achats_etrangers")
      .select("depense_id, origine, pays, fournisseur_tva, depenses(date_depense, fournisseur, montant_ht)")
      .eq("entreprise_id", e.id)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase.from("depenses").select("id, date_depense, fournisseur, montant_ht").eq("entreprise_id", e.id).gte("date_depense", f.debut).order("date_depense", { ascending: false }).limit(300),
  ]);
  if (eDecl) throw new Error(eDecl.message);
  const parametres = (p as ParametresER | null) ?? { active: false, debut: DEBUT_OBLIGATION_PME, frequence_transactions: null, frequence_paiements: null };
  const paActive = Boolean((pa as { active: boolean } | null)?.active);
  const config = configurationPA();
  const freq = frequences(e, parametres);

  const dernieres = new Map<string, DerniereDeclaration>();
  for (const d of (decl ?? []) as DerniereDeclaration[]) {
    const cle = `${d.flux}|${d.debut}`;
    if (!dernieres.has(cle)) dernieres.set(cle, d);
  }

  // Aperçu calculé en direct (données lues avec la session : RLS)
  const parFlux = (["transactions", "paiements"] as const).map((flux) => ({ flux, periodes: periodesEntre(f.debut, f.fin, freq[flux]).reverse() }));
  const toutes = parFlux.flatMap((x) => x.periodes);
  const debutSources = toutes.map((x) => x.debut).sort()[0] ?? f.debut;
  const finSources = toutes.map((x) => x.fin).sort().at(-1) ?? f.fin;
  const sources = await chargerSources(supabase, e.id, debutSources, finSources);
  const apercu = (flux: FluxEReporting, periode: PeriodeER) => calculer(flux, periode, declarant(e), sources).totaux;

  const achats = (achatsData ?? []) as unknown as AchatQualifie[];
  const qualifiees = new Set(achats.map((a) => a.depense_id));
  const depenses = ((depensesData ?? []) as DepenseLigne[]).filter((d) => !qualifiees.has(d.id));

  const champsParametres = (
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="flex items-center gap-2 text-sm sm:col-span-3">
        <input type="checkbox" name="active" defaultChecked={parametres.active} />
        Préparer et transmettre automatiquement chaque période échue (tâche quotidienne)
      </label>
      <div>
        <label className="etiquette" htmlFor="debut">À partir du</label>
        <input id="debut" name="debut" type="date" defaultValue={parametres.debut} className="champ" required />
      </div>
      {(["transactions", "paiements"] as const).map((flux) => (
        <div key={flux}>
          <label className="etiquette" htmlFor={`frequence_${flux}`}>{LIBELLES_FLUX[flux]}</label>
          <select id={`frequence_${flux}`} name={`frequence_${flux}`} className="champ" defaultValue={(flux === "transactions" ? parametres.frequence_transactions : parametres.frequence_paiements) ?? ""}>
            <option value="">Selon le régime de TVA ({LIBELLES_FREQUENCE[FREQUENCES_PAR_DEFAUT[e.regime_tva][flux]].toLowerCase()})</option>
            {FREQUENCES.map((x) => <option key={x} value={x}>{LIBELLES_FREQUENCE[x]}</option>)}
          </select>
        </div>
      ))}
    </div>
  );

  return (
    <div className="space-y-4">
      <h1 className="titre">E-reporting</h1>
      <p className="text-sm text-discret">
        Les opérations qui ne passent pas par une facture électronique entre entreprises françaises sont déclarées à
        l'administration par la plateforme agréée : ventes aux particuliers, ventes à des clients étrangers et achats auprès
        de fournisseurs étrangers (données de transaction), encaissements des prestations de services vendues à des
        particuliers (données de paiement).{" "}
        <Link href="/aide#e-reporting" className="text-accent hover:underline">En savoir plus</Link>
      </p>
      {!paActive && (
        <p className="carte text-sm">
          La facture électronique n'est pas activée : aucune transmission possible.{" "}
          <Link href="/parametres#facture-electronique" className="text-accent hover:underline">Activer dans Paramètres</Link>
        </p>
      )}
      {!config.configure && <p className="carte text-sm text-danger">{config.raison}.</p>}
      {config.configure && config.fournisseur.simulation && <p className="text-sm text-discret">Mode simulation : aucune donnée n'est réellement transmise.</p>}

      <section className="carte space-y-2" aria-labelledby="reglages-er">
        <h2 id="reglages-er" className="font-medium">Réglages</h2>
        <p className="text-xs text-discret">
          Fréquences par défaut selon votre régime de TVA : hypothèses à vérifier sur les textes en vigueur, modifiables ici.
          Date limite indicative : {DELAI_TRANSMISSION_JOURS} jours après la fin de chaque période. Transmission automatique
          à partir de la date choisie (obligation des PME prévue au {dateFr(DEBUT_OBLIGATION_PME)}).
        </p>
        {estAdmin && peutEcrire ? (
          <FormulaireAction action={enregistrerParametresER} libelle="Enregistrer les réglages d'e-reporting">{champsParametres}</FormulaireAction>
        ) : (
          <fieldset disabled>{champsParametres}</fieldset>
        )}
      </section>

      {parFlux.map(({ flux, periodes }) => (
        <section key={flux} className="carte space-y-2 overflow-x-auto" aria-labelledby={`flux-${flux}`}>
          <h2 id={`flux-${flux}`} className="font-medium">{LIBELLES_FLUX[flux]} <span className="text-sm font-normal text-discret">— {LIBELLES_FREQUENCE[freq[flux]].toLowerCase()}</span></h2>
          <table className="tableau">
            <thead><tr><th>Période</th><th className="num">Opérations</th><th className="num">HT</th><th className="num">TVA</th><th>Statut</th><th>Date limite</th><th></th></tr></thead>
            <tbody>
              {periodes.map((periode) => {
                const d = dernieres.get(`${flux}|${periode.debut}`);
                const t = d ? { nb_operations: d.nb_operations, montant_ht: Number(d.montant_ht), montant_tva: Number(d.montant_tva) } : apercu(flux, periode);
                const enCours = periode.fin >= jour;
                const avantDebut = periode.fin < parametres.debut;
                const etat = d
                  ? <span className={`pastille ${COULEURS_STATUT_ER[d.statut] ?? ""}`}>{LIBELLES_STATUT_EREPORTING[d.statut as keyof typeof LIBELLES_STATUT_EREPORTING] ?? d.statut}{d.version > 1 ? ` (v${d.version})` : ""}</span>
                  : <span className="text-sm text-discret">{enCours ? "En cours" : t.nb_operations === 0 ? "Aucune opération" : avantDebut ? "Avant le début" : "Non transmise"}</span>;
                return (
                  <tr key={periode.debut}>
                    <td><Link href={`/e-reporting/${flux}/${periode.debut}`} className="text-accent hover:underline">{periode.libelle}</Link></td>
                    <td className="num">{t.nb_operations}</td>
                    <td className="num">{eur(t.montant_ht)}</td>
                    <td className="num">{eur(t.montant_tva)}</td>
                    <td>{etat}</td>
                    <td>{enCours ? "—" : dateFr(dateLimite(periode))}</td>
                    <td>
                      {peutEcrire && paActive && config.configure && !enCours && !d && t.nb_operations > 0 && (
                        <FormulaireAction action={transmettrePeriode.bind(null, flux, periode.debut)} libelle="Transmettre" variante="normal">{null}</FormulaireAction>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}

      <section className="carte space-y-3" aria-labelledby="achats-etrangers">
        <h2 id="achats-etrangers" className="font-medium">Achats auprès de fournisseurs étrangers</h2>
        <p className="text-sm text-discret">
          Indiquez les dépenses payées à un fournisseur établi hors de France : elles figurent dans les données de transaction
          de leur période. Les factures reçues par la plateforme d'un fournisseur identifié par un numéro de TVA étranger sont
          reprises automatiquement.
        </p>
        {peutEcrire && depenses.length > 0 && (
          <FormulaireAction action={qualifierAchat} libelle="Déclarer comme achat à l'étranger" variante="normal">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-3">
                <label className="etiquette" htmlFor="depense_id">Dépense</label>
                <select id="depense_id" name="depense_id" className="champ" required>
                  {depenses.map((d) => <option key={d.id} value={d.id}>{dateFr(d.date_depense)} — {d.fournisseur} — {eur(d.montant_ht)} HT</option>)}
                </select>
              </div>
              <div>
                <label className="etiquette" htmlFor="pays">Pays du fournisseur (code ISO)</label>
                <input id="pays" name="pays" className="champ" required minLength={2} maxLength={2} placeholder="DE, US…" pattern="[A-Za-z]{2}" />
              </div>
              <div>
                <label className="etiquette" htmlFor="fournisseur_tva">N° de TVA du fournisseur (UE)</label>
                <input id="fournisseur_tva" name="fournisseur_tva" className="champ" maxLength={20} />
              </div>
            </div>
          </FormulaireAction>
        )}
        {achats.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="tableau">
              <thead><tr><th>Date</th><th>Fournisseur</th><th>Pays</th><th>N° TVA</th><th className="num">HT</th><th></th></tr></thead>
              <tbody>
                {achats.map((a) => (
                  <tr key={a.depense_id}>
                    <td>{dateFr(a.depenses?.date_depense)}</td>
                    <td>{a.depenses?.fournisseur ?? "—"}</td>
                    <td>{a.pays} ({a.origine === "ue" ? "UE" : "hors UE"})</td>
                    <td>{a.fournisseur_tva || "—"}</td>
                    <td className="num">{eur(a.depenses?.montant_ht ?? 0)}</td>
                    <td>{peutEcrire && <FormulaireAction action={retirerAchat.bind(null, a.depense_id)} libelle="Retirer" variante="normal">{null}</FormulaireAction>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-discret">Aucun achat à l'étranger déclaré.</p>
        )}
      </section>
    </div>
  );
}
