import Link from "next/link";
import { EtatVide } from "@/components/EtatVide";
import { FormulaireAction } from "@/components/FormulaireAction";
import { contexte } from "@/lib/auth";
import { comptesActifs, IMPORT_AUTOMATIQUE, nomCompte } from "@/lib/banque/comptes";
import { listerComptesBancaires, listerDepensesOuvertes, listerFacturesOuvertes } from "@/lib/banque/requetes";
import {
  devinerCompte,
  devinerFournisseur,
  suggererDepenses,
  suggererFactures,
  type DepenseOuverte,
  type FactureOuverte,
  type OperationBancaire,
} from "@/lib/banque/suggestions";
import { dateFr, eur } from "@/lib/format";
import type { Compte, CompteBancaire } from "@/lib/types";
import {
  annulerRapprochement,
  creerDepenseDepuisOperation,
  creerOdDepuisOperation,
  ignorerOperation,
  importerReleve,
  rapprochementAutomatique,
  rapprocherDepense,
  rapprocherFacture,
  rapprocherFactureChoisie,
  rapprocherVirementInterne,
  supprimerOperation,
} from "./actions";

const OD_CREDIT: [string, string][] = [
  ["101300", "Apport en capital"],
  ["455000", "Apport en compte courant d'associé"],
  ["445670", "Remboursement de crédit de TVA"],
  ["768000", "Intérêts reçus"],
  ["164000", "Déblocage d'emprunt"],
  ["771000", "Produit exceptionnel"],
  ["580000", "Virement interne"],
];
const OD_DEBIT: [string, string][] = [
  ["445710", "Paiement de TVA"],
  ["444000", "Paiement d'impôt sur les sociétés"],
  ["641000", "Rémunération du président"],
  ["645000", "Cotisations sociales"],
  ["455000", "Remboursement de compte courant"],
  ["457000", "Paiement de dividendes"],
  ["627000", "Frais bancaires"],
  ["164000", "Remboursement d'emprunt (capital)"],
  ["661000", "Intérêts d'emprunt"],
  ["580000", "Virement interne"],
];

type Props = {
  op: OperationBancaire;
  factures: FactureOuverte[];
  depenses: DepenseOuverte[];
  comptes: Compte[];
  historique: { fournisseur: string; compte: string }[];
  franchise: boolean;
  /** Comptes bancaires actifs de l'entreprise (virement interne vers / depuis l'un d'eux) */
  comptesBancaires: CompteBancaire[];
  /** Nom du compte de l'opération, affiché quand toutes les opérations sont listées */
  nomDuCompte: string | null;
};

function CarteOperation({ op, factures, depenses, comptes, historique, franchise, comptesBancaires, nomDuCompte }: Props) {
  const credit = op.montant > 0;
  const sf = suggererFactures(op, factures);
  const sd = suggererDepenses(op, depenses);
  const compte = devinerCompte(op.libelle, historique) ?? "606300";
  const autresComptes = comptesBancaires.filter((c) => c.id !== op.compte_bancaire_id);

  return (
    <details className="carte">
      <summary className="flex cursor-pointer flex-wrap items-center gap-3">
        <span className="w-24 tabular-nums text-discret">{dateFr(op.date_operation)}</span>
        <span className="min-w-0 flex-1 truncate" title={op.libelle}>{op.libelle || "—"}</span>
        {nomDuCompte && <span className="pastille">{nomDuCompte}</span>}
        {(sf.length > 0 || sd.length > 0) && <span className="pastille border-accent text-accent">suggestion</span>}
        <span className={`num w-28 font-semibold ${credit ? "text-succes" : ""}`}>{credit ? "+" : ""}{eur(op.montant)}</span>
      </summary>

      <div className="mt-3 space-y-3 border-t border-bord pt-3">
        {sf.map((s) => (
          <div key={s.cible.id} className="flex flex-wrap items-center gap-2 text-sm">
            <FormulaireAction action={rapprocherFacture.bind(null, op.id, s.cible.id)} libelle={`Encaisser ${s.cible.numero}`} descriptionBouton={`Rapprocher cette opération de la facture ${s.cible.numero} (${s.cible.client})`}>{null}</FormulaireAction>
            <span>{s.cible.client} — reste dû {eur(s.cible.reste)}</span>
            <span className="text-xs text-discret">({s.raisons.join(", ")})</span>
          </div>
        ))}
        {sd.map((s) => (
          <div key={s.cible.id} className="flex flex-wrap items-center gap-2 text-sm">
            <FormulaireAction action={rapprocherDepense.bind(null, op.id, s.cible.id)} libelle={`Régler : ${s.cible.fournisseur}`}>{null}</FormulaireAction>
            <span>{dateFr(s.cible.date_depense)} — {eur(s.cible.ttc)}</span>
            <span className="text-xs text-discret">({s.raisons.join(", ")})</span>
          </div>
        ))}

        <div className="grid gap-3 lg:grid-cols-2">
          {credit ? (
            <FormulaireAction action={rapprocherFactureChoisie.bind(null, op.id)} libelle="Encaisser" variante="normal" className="rounded-md border border-bord p-3">
              <label className="etiquette" htmlFor={`f-${op.id}`}>Règlement d'une facture</label>
              <select id={`f-${op.id}`} name="facture_id" className="champ" defaultValue="">
                <option value="" disabled>Choisir une facture ouverte…</option>
                {factures.filter((f) => f.reste + 0.005 >= op.montant).map((f) => (
                  <option key={f.id} value={f.id}>{f.numero} — {f.client} — reste {eur(f.reste)}</option>
                ))}
              </select>
            </FormulaireAction>
          ) : (
            <FormulaireAction action={creerDepenseDepuisOperation.bind(null, op.id)} libelle="Créer la dépense" variante="normal" className="rounded-md border border-bord p-3">
              <p className="etiquette">Nouvelle dépense payée (pensez à joindre la facture ensuite)</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <input name="fournisseur" defaultValue={devinerFournisseur(op.libelle)} className="champ" aria-label="Fournisseur" placeholder="Fournisseur" required />
                <select name="compte" defaultValue={compte} className="champ" aria-label="Catégorie">
                  {comptes.map((c) => <option key={c.numero} value={c.numero}>{c.libelle}</option>)}
                </select>
                <select name="taux_tva" defaultValue={franchise ? "0" : "20"} className="champ" aria-label="Taux de TVA">
                  {[20, 10, 5.5, 2.1, 0].map((t) => <option key={t} value={t}>TVA {t} %</option>)}
                </select>
                <input name="libelle" placeholder="Libellé (facultatif)" aria-label="Libellé de la dépense (facultatif)" className="champ" />
              </div>
            </FormulaireAction>
          )}

          <FormulaireAction action={creerOdDepuisOperation.bind(null, op.id)} libelle="Enregistrer" variante="normal" className="rounded-md border border-bord p-3">
            <label className="etiquette" htmlFor={`od-${op.id}`}>Autre mouvement</label>
            <div className="grid gap-2 sm:grid-cols-2">
              <select id={`od-${op.id}`} name="contrepartie" className="champ">
                {(credit ? OD_CREDIT : OD_DEBIT).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <input name="libelle" placeholder="Libellé (facultatif)" aria-label="Libellé du mouvement (facultatif)" className="champ" />
            </div>
          </FormulaireAction>

          {autresComptes.length > 0 && (
            <FormulaireAction action={rapprocherVirementInterne.bind(null, op.id)} libelle="Rapprocher le virement" variante="normal" className="rounded-md border border-bord p-3">
              <label className="etiquette" htmlFor={`vi-${op.id}`}>{credit ? "Virement interne reçu de" : "Virement interne vers"}</label>
              <select id={`vi-${op.id}`} name="autre_compte_id" className="champ">
                {autresComptes.map((c) => <option key={c.id} value={c.id}>{nomCompte(c)}</option>)}
              </select>
              <p className="mt-1 text-xs text-discret">Relie ce mouvement au virement déjà enregistré sur l&apos;autre compte (même montant, à 7 jours près), ou l&apos;enregistre.</p>
            </FormulaireAction>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <FormulaireAction action={ignorerOperation.bind(null, op.id)} libelle="Ignorer" variante="normal" descriptionBouton="Ignorer cette opération (annulable depuis « Traitées »)">{null}</FormulaireAction>
          <FormulaireAction action={supprimerOperation.bind(null, op.id)} libelle="Supprimer (import erroné)" variante="danger" confirmation="Supprimer cette opération importée ? À réserver aux lignes importées par erreur.">{null}</FormulaireAction>
        </div>
      </div>
    </details>
  );
}

export default async function PageBanque(props: PageProps<"/banque">) {
  const sp = await props.searchParams;
  const vue = sp.vue === "traitees" ? "traitees" : "a_traiter";
  const { supabase, entreprise, peutEcrire } = await contexte();
  const comptesBancaires = await listerComptesBancaires(supabase, entreprise.id);
  const actifs = comptesActifs(comptesBancaires);
  const filtre = comptesBancaires.find((x) => x.id === (typeof sp.compte === "string" ? sp.compte : "")) ?? null;
  const nomParId = new Map(comptesBancaires.map((x) => [x.id, nomCompte(x)]));
  const lien = (v: "a_traiter" | "traitees", compte: string | null) => {
    const q = new URLSearchParams();
    if (v === "traitees") q.set("vue", "traitees");
    if (compte) q.set("compte", compte);
    const t = q.toString();
    return t ? `/banque?${t}` : "/banque";
  };

  let requeteOps = supabase
    .from("operations_bancaires")
    .select("*")
    .eq("entreprise_id", entreprise.id)
    .in("statut", vue === "a_traiter" ? ["a_traiter"] : ["rapprochee", "ignoree"]);
  let requeteNb = supabase.from("operations_bancaires").select("id", { count: "exact", head: true }).eq("entreprise_id", entreprise.id).eq("statut", "a_traiter");
  if (filtre) {
    requeteOps = requeteOps.eq("compte_bancaire_id", filtre.id);
    requeteNb = requeteNb.eq("compte_bancaire_id", filtre.id);
  }

  const [{ data: o, error }, factures, depenses, { data: hist }, { data: c }, { data: s }, { count: nbATraiter }] = await Promise.all([
    requeteOps.order("date_operation", { ascending: vue === "a_traiter" }).limit(vue === "a_traiter" ? 60 : 200),
    listerFacturesOuvertes(supabase, entreprise.id),
    listerDepensesOuvertes(supabase, entreprise.id),
    supabase.from("depenses").select("fournisseur, compte").eq("entreprise_id", entreprise.id).order("created_at", { ascending: false }).limit(300),
    supabase.from("plan_comptes").select("*").eq("usage_depense", true).order("libelle"),
    supabase.rpc("soldes", { p_entreprise: entreprise.id, p_debut: "1900-01-01", p_fin: "2999-12-31" }),
    requeteNb,
  ]);
  if (error) throw new Error(error.message);
  const ops = (o ?? []) as OperationBancaire[];
  const historique = (hist ?? []) as { fournisseur: string; compte: string }[];
  const comptes = (c ?? []) as Compte[];
  const banque = ((s ?? []) as { compte_num: string; debit: number; credit: number }[])
    .filter((x) => (filtre ? x.compte_num === filtre.compte_num : x.compte_num.startsWith("512")))
    .reduce((t, x) => t + Number(x.debit) - Number(x.credit), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="titre mr-auto">Banque</h1>
        <Link href={lien("a_traiter", filtre?.id ?? null)} className={vue === "a_traiter" ? "btn border-accent" : "btn"} aria-current={vue === "a_traiter" ? "page" : undefined}>À traiter ({nbATraiter ?? 0})</Link>
        <Link href={lien("traitees", filtre?.id ?? null)} className={vue === "traitees" ? "btn border-accent" : "btn"} aria-current={vue === "traitees" ? "page" : undefined}>Traitées</Link>
        <Link href="/banque/comptes" className="btn">Comptes bancaires</Link>
      </div>

      {comptesBancaires.length > 1 && (
        <nav aria-label="Compte bancaire affiché" className="flex flex-wrap gap-2 text-sm">
          <Link href={lien(vue, null)} className={!filtre ? "pastille border-accent text-accent" : "pastille"} aria-current={!filtre ? "page" : undefined}>Tous les comptes</Link>
          {comptesBancaires.filter((x) => !x.archive || x.id === filtre?.id).map((x) => (
            <Link key={x.id} href={lien(vue, x.id)} className={filtre?.id === x.id ? "pastille border-accent text-accent" : "pastille"} aria-current={filtre?.id === x.id ? "page" : undefined}>{nomCompte(x)}</Link>
          ))}
        </nav>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="carte"><p className="etiquette">Solde bancaire en comptabilité{filtre ? ` — ${filtre.libelle}` : comptesBancaires.length > 1 ? " (tous les comptes)" : ""}</p><p className="text-xl font-semibold tabular-nums">{eur(banque)}</p><p className="text-xs text-discret">À comparer au solde de votre relevé : un écart signale un oubli.</p></div>
        <div className="carte"><p className="etiquette">Factures en attente de paiement</p><p className="text-xl font-semibold tabular-nums">{eur(factures.reduce((t, f) => t + f.reste, 0))}</p></div>
        <div className="carte"><p className="etiquette">Dépenses saisies non payées</p><p className="text-xl font-semibold tabular-nums">{eur(depenses.reduce((t, d) => t + d.ttc, 0))}</p></div>
      </div>

      {peutEcrire && (
        <div className="grid gap-3 lg:grid-cols-[2fr_1fr]">
          <FormulaireAction action={importerReleve} libelle="Importer" className="carte">
            <label className="etiquette" htmlFor="releve">Relevé bancaire (CSV, OFX ou QIF exporté depuis votre banque)</label>
            <input id="releve" name="releve" type="file" accept=".csv,.ofx,.qfx,.qif,.txt,text/csv" className="champ" required />
            {actifs.length > 1 ? (
              <div className="mt-2">
                <label className="etiquette" htmlFor="compte_bancaire_id">Compte bancaire du relevé</label>
                <select id="compte_bancaire_id" name="compte_bancaire_id" className="champ" defaultValue={filtre && !filtre.archive ? filtre.id : IMPORT_AUTOMATIQUE}>
                  <option value={IMPORT_AUTOMATIQUE}>Détection automatique (IBAN du relevé, sinon compte par défaut)</option>
                  {actifs.map((x) => <option key={x.id} value={x.id}>{nomCompte(x)}</option>)}
                </select>
              </div>
            ) : (
              <input type="hidden" name="compte_bancaire_id" value={IMPORT_AUTOMATIQUE} />
            )}
            <p className="mt-1 text-xs text-discret">Réimporter un relevé qui chevauche le précédent ne crée pas de doublon.</p>
          </FormulaireAction>
          <FormulaireAction action={rapprochementAutomatique} libelle="Rapprocher automatiquement" variante="normal" className="carte">
            <p className="text-sm">Encaisse les virements dont le libellé contient le numéro de facture et le montant exact.</p>
          </FormulaireAction>
        </div>
      )}

      {vue === "a_traiter" ? (
        <div className="space-y-2">
          {ops.length === 0 && (
            <EtatVide titre="Aucune opération à traiter" aide="banque">
              {peutEcrire
                ? "Téléchargez un relevé au format CSV ou OFX depuis l'espace en ligne de votre banque, puis importez-le ci-dessus. Chaque opération apparaîtra ici avec des suggestions : facture à encaisser, dépense à régler ou dépense à créer."
                : "Toutes les opérations importées ont été traitées."}
            </EtatVide>
          )}
          {ops.map((op) =>
            peutEcrire ? (
              <CarteOperation key={op.id} op={op} factures={factures} depenses={depenses} comptes={comptes} historique={historique} franchise={entreprise.regime_tva === "franchise"} comptesBancaires={actifs} nomDuCompte={!filtre && comptesBancaires.length > 1 ? nomParId.get(op.compte_bancaire_id ?? "") ?? null : null} />
            ) : (
              <div key={op.id} className="carte flex gap-3 text-sm"><span>{dateFr(op.date_operation)}</span><span className="flex-1">{op.libelle}</span>{!filtre && comptesBancaires.length > 1 && <span className="pastille">{nomParId.get(op.compte_bancaire_id ?? "")}</span>}<span className="num">{eur(op.montant)}</span></div>
            ),
          )}
        </div>
      ) : (
        <div className="carte overflow-x-auto">
          {ops.length === 0 && <p className="text-sm text-discret">Aucune opération traitée pour l'instant.</p>}
          {ops.length > 0 && (
          <table className="tableau">
            <thead><tr><th>Date</th><th>Libellé</th><th>Compte</th><th>Traitement</th><th className="num">Montant</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {ops.map((op) => (
                <tr key={op.id}>
                  <td>{dateFr(op.date_operation)}</td>
                  <td>{op.libelle}</td>
                  <td className="text-xs">{nomParId.get(op.compte_bancaire_id ?? "") ?? "—"}</td>
                  <td>{op.statut === "ignoree" ? "Ignorée" : op.paiement_id ? "Encaissement facture" : op.depense_id ? "Dépense" : "Opération diverse"}</td>
                  <td className="num">{eur(op.montant)}</td>
                  <td className="text-right">
                    {peutEcrire && (
                      <FormulaireAction action={annulerRapprochement.bind(null, op.id)} libelle="Annuler" variante="normal" confirmation="Annuler ce traitement ? L'encaissement ou l'écriture créés seront supprimés." descriptionBouton={`Annuler le traitement de l'opération du ${dateFr(op.date_operation)}`}>{null}</FormulaireAction>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          )}
        </div>
      )}
    </div>
  );
}
