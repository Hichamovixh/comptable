import Link from "next/link";
import { notFound } from "next/navigation";
import { FormulaireAction } from "@/components/FormulaireAction";
import { contexte } from "@/lib/auth";
import { aujourdhui, dateFr, eur } from "@/lib/format";
import type { Compte } from "@/lib/types";
import { accepterFactureRecue, refuserFactureRecue } from "../actions";
import { COULEURS_TRAITEMENT, LIBELLES_TRAITEMENT, type StatutTraitement } from "../libelles";

type FactureRecue = {
  id: string;
  fournisseur_nom: string;
  fournisseur_siren: string;
  fournisseur_tva: string;
  numero: string;
  type_document: string;
  date_emission: string | null;
  date_echeance: string | null;
  devise: string;
  total_ht: number | null;
  total_tva: number | null;
  total_ttc: number | null;
  ventilation_tva: { categorie?: string; taux: number; base_ht: number; tva: number }[];
  lignes: { designation: string; quantite: number | null; prix_unitaire_ht: number | null; total_ht: number | null; taux_tva: number | null }[];
  alertes: string[];
  fichier_path: string | null;
  fichier_type: string | null;
  statut: StatutTraitement;
  motif_refus: string | null;
  depense_id: string | null;
  traitee_le: string | null;
  reponse_pa_le: string | null;
  reponse_pa_erreur: string | null;
  recue_le: string;
};

const TYPES: Record<string, string> = { "380": "Facture", "381": "Avoir", "384": "Facture rectificative", "386": "Facture d'acompte", "389": "Autofacture" };

/** Catégorie proposée d'après le nom du fournisseur et ses factures déjà acceptées. */
function categorieProposee(nom: string, historique: string | null): string {
  if (historique) return historique;
  const n = nom.toLowerCase();
  if (/h[ée]bergement|logiciel|saas|cloud|nuage/.test(n)) return "651000";
  if (/imprim|fourniture|bureau/.test(n)) return "606400";
  if (/avocat|juridique|comptab|conseil|notaire/.test(n)) return "622600";
  if (/t[ée]l[ée]com|mobile|internet|orange|poste/.test(n)) return "626000";
  if (/assurance/.test(n)) return "616000";
  return "604000";
}

export default async function PageFactureRecue(props: PageProps<"/factures-recues/[id]">) {
  const { id } = await props.params;
  const { supabase, entreprise, peutEcrire } = await contexte();
  const { data, error } = await supabase.from("factures_recues").select("*").eq("id", id).eq("entreprise_id", entreprise.id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) notFound();
  const r = data as FactureRecue;

  const [{ data: c }, { data: precedente }, apercu] = await Promise.all([
    supabase.from("plan_comptes").select("*").eq("usage_depense", true).order("libelle"),
    r.fournisseur_siren
      ? supabase
          .from("factures_recues")
          .select("depenses(compte)")
          .eq("entreprise_id", entreprise.id)
          .eq("fournisseur_siren", r.fournisseur_siren)
          .eq("statut", "acceptee")
          .not("depense_id", "is", null)
          .order("traitee_le", { ascending: false })
          .limit(1)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    r.fichier_path ? supabase.storage.from("factures_recues").createSignedUrl(r.fichier_path, 600) : Promise.resolve({ data: null }),
  ]);
  const comptes = (c ?? []) as Compte[];
  const comptePrecedent = (precedente as { depenses: { compte: string } | null } | null)?.depenses?.compte ?? null;
  const urlFichier = (apercu.data as { signedUrl: string } | null)?.signedUrl ?? null;
  const estPdf = r.fichier_type === "application/pdf";
  const montantsOk = r.total_ht !== null && r.total_tva !== null && r.devise === "EUR" && r.type_document !== "381";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/factures-recues" className="btn" aria-label="Retour aux factures reçues">←</Link>
        <h1 className="titre">{TYPES[r.type_document] ?? "Document"} {r.numero}</h1>
        <span className={`pastille ${COULEURS_TRAITEMENT[r.statut]}`}>{LIBELLES_TRAITEMENT[r.statut]}</span>
        {urlFichier && (
          <a href={urlFichier} target="_blank" rel="noreferrer" className="btn ml-auto" aria-label={`Ouvrir le ${estPdf ? "PDF" : "XML"} (nouvel onglet)`}>
            Ouvrir le {estPdf ? "PDF" : "XML"}
          </a>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <div className="carte">
          <p className="etiquette">Fournisseur</p>
          <p>{r.fournisseur_nom}</p>
          <p className="text-xs text-discret">{r.fournisseur_siren && `SIREN ${r.fournisseur_siren}`}{r.fournisseur_tva && ` · TVA ${r.fournisseur_tva}`}</p>
        </div>
        <div className="carte"><p className="etiquette">Émise le / échéance</p><p>{dateFr(r.date_emission)} → {dateFr(r.date_echeance)}</p></div>
        <div className="carte"><p className="etiquette">HT / TVA</p><p>{r.total_ht === null ? "—" : eur(r.total_ht)} / {r.total_tva === null ? "—" : eur(r.total_tva)}</p></div>
        <div className="carte"><p className="etiquette">Total TTC</p><p className="text-lg font-semibold">{r.total_ttc === null ? "—" : `${eur(r.total_ttc)}${r.devise !== "EUR" ? ` (${r.devise})` : ""}`}</p></div>
      </div>

      {r.alertes.length > 0 && (
        <div className="carte text-sm" role="note">
          <p className="font-medium text-danger">Points à vérifier</p>
          <ul className="ml-4 list-disc">{r.alertes.map((a) => <li key={a}>{a}</li>)}</ul>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="carte space-y-3 overflow-x-auto">
          <h2 className="font-medium">Lignes</h2>
          <table className="tableau">
            <thead><tr><th>Désignation</th><th className="num">Qté</th><th className="num">PU HT</th><th className="num">TVA</th><th className="num">Total HT</th></tr></thead>
            <tbody>
              {r.lignes.map((l, i) => (
                <tr key={i}>
                  <td>{l.designation}</td>
                  <td className="num">{l.quantite ?? ""}</td>
                  <td className="num">{l.prix_unitaire_ht === null ? "" : eur(l.prix_unitaire_ht)}</td>
                  <td className="num">{l.taux_tva === null ? "" : `${l.taux_tva} %`}</td>
                  <td className="num">{l.total_ht === null ? "" : eur(l.total_ht)}</td>
                </tr>
              ))}
              {r.lignes.length === 0 && <tr><td colSpan={5} className="text-discret">Pas de détail des lignes dans le document.</td></tr>}
            </tbody>
          </table>
          {r.ventilation_tva.length > 0 && (
            <table className="tableau">
              <thead><tr><th>Taux</th><th className="num">Base HT</th><th className="num">TVA</th></tr></thead>
              <tbody>
                {r.ventilation_tva.map((v, i) => (
                  <tr key={i}><td>{v.taux} %{v.categorie && v.categorie !== "S" ? ` (${v.categorie})` : ""}</td><td className="num">{eur(v.base_ht)}</td><td className="num">{eur(v.tva)}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {urlFichier && estPdf ? (
          <div className="carte p-0">
            <object data={urlFichier} type="application/pdf" className="h-[36rem] w-full rounded" aria-label={`Aperçu de la facture ${r.numero}`}>
              <p className="p-4 text-sm">Aperçu indisponible dans ce navigateur : <a href={urlFichier} target="_blank" rel="noreferrer" className="text-accent hover:underline">ouvrir le PDF</a>.</p>
            </object>
          </div>
        ) : (
          <div className="carte text-sm text-discret">Document reçu au format XML seul : pas d'aperçu PDF.</div>
        )}
      </div>

      {r.statut === "a_traiter" && peutEcrire && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="carte">
            <h2 className="mb-2 font-medium">Accepter</h2>
            {montantsOk ? (
              <FormulaireAction action={accepterFactureRecue.bind(null, r.id)} libelle="Accepter et créer la dépense">
                <p className="mb-2 text-sm text-discret">
                  Une dépense est créée avec ces montants{entreprise.regime_tva === "franchise" ? " (TVA non récupérable : comptée dans la charge)" : ""}
                  {estPdf ? " et le PDF en justificatif" : ""}.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="etiquette" htmlFor="compte">Catégorie</label>
                    <select id="compte" name="compte" className="champ" defaultValue={categorieProposee(r.fournisseur_nom, comptePrecedent)}>
                      {comptes.map((x) => <option key={x.numero} value={x.numero}>{x.libelle}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="flex items-center gap-2 pt-5 text-sm"><input type="checkbox" name="payee" /> Déjà payée le</label>
                    <input name="date_paiement" type="date" defaultValue={aujourdhui()} className="champ" aria-label="Date de paiement" />
                  </div>
                </div>
              </FormulaireAction>
            ) : (
              <p className="text-sm text-discret">
                {r.type_document === "381" ? "Avoir fournisseur" : "Montants incomplets ou en devise étrangère"} : saisissez l'opération à la main dans{" "}
                <Link href="/depenses" className="text-accent hover:underline">Dépenses</Link>, puis refusez ou conservez ce document.
              </p>
            )}
          </div>
          <div className="carte">
            <h2 className="mb-2 font-medium">Refuser</h2>
            <FormulaireAction action={refuserFactureRecue.bind(null, r.id)} libelle="Refuser la facture" variante="danger" confirmation="Refuser cette facture ? Le fournisseur sera informé du refus et de son motif.">
              <label className="etiquette" htmlFor="motif">Motif (transmis au fournisseur)</label>
              <textarea id="motif" name="motif" rows={3} required minLength={3} maxLength={500} className="champ" placeholder="Ex. : prestation non commandée, montant erroné, déjà facturé…" />
            </FormulaireAction>
          </div>
        </div>
      )}

      {r.statut !== "a_traiter" && (
        <div className="carte space-y-1 text-sm">
          <p>
            {r.statut === "acceptee" ? "Acceptée" : "Refusée"} le {dateFr(r.traitee_le?.slice(0, 10))}
            {r.statut === "refusee" && r.motif_refus && <> — motif : {r.motif_refus}</>}
          </p>
          {r.statut === "acceptee" && r.depense_id && <p><Link href="/depenses" className="text-accent hover:underline">Voir la dépense créée</Link></p>}
          <p className="text-discret">
            {r.reponse_pa_le ? `Réponse transmise au fournisseur le ${dateFr(r.reponse_pa_le.slice(0, 10))}.` : r.reponse_pa_erreur ? `Réponse au fournisseur en attente (${r.reponse_pa_erreur}) : nouvel essai automatique.` : "Réponse au fournisseur en attente de transmission."}
          </p>
        </div>
      )}
    </div>
  );
}
