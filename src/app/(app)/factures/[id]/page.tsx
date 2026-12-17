import Link from "next/link";
import { notFound } from "next/navigation";
import { BoutonEnvoyer } from "@/components/BoutonEnvoyer";
import { BoutonRelancer } from "@/components/BoutonRelancer";
import { FormFacture } from "@/components/FormFacture";
import { niveauDu, PALIERS } from "@/lib/relances";
import { etatPartage } from "../../documents/envoi";
import { creerModeleDepuisFacture } from "../recurrentes/actions";
import { FactureElectronique } from "./FactureElectronique";
import { FormulaireAction } from "@/components/FormulaireAction";
import { contexte } from "@/lib/auth";
import { comptesActifs, nomCompte } from "@/lib/banque/comptes";
import { listerComptesBancaires } from "@/lib/banque/requetes";
import { COULEUR_ETAT, etatFacture, LIBELLE_ETAT, resteDu, type FactureAvecPaiements } from "@/lib/factures";
import { aujourdhui, dateFr, eur, jourParis } from "@/lib/format";
import { listerArticles, listerClients } from "@/lib/requetes";
import type { Paiement } from "@/lib/types";
import {
  ajouterPaiement,
  creerAvoir,
  dupliquerFacture,
  emettreFacture,
  modifierFacture,
  supprimerBrouillon,
  supprimerPaiement,
} from "../actions";

const MODES: Record<string, string> = {
  virement: "Virement",
  cb: "Carte",
  cheque: "Chèque",
  especes: "Espèces",
  prelevement: "Prélèvement",
  compensation: "Compensation (avoir)",
  autre: "Autre",
};

export default async function PageFacture(props: PageProps<"/factures/[id]">) {
  const { id } = await props.params;
  const { supabase, entreprise, peutEcrire } = await contexte();
  const [{ data }, { data: pData }, clients, articles, comptesBancaires, { data: choix }] = await Promise.all([
    supabase.from("factures").select("*, paiements(montant), avoirs:factures!facture_origine_id(total_ttc, statut), clients(nom, email)").eq("id", id).eq("entreprise_id", entreprise.id).maybeSingle(),
    supabase.from("paiements").select("*").eq("facture_id", id).order("date_paiement"),
    listerClients(),
    listerArticles(),
    listerComptesBancaires(supabase, entreprise.id),
    supabase.from("factures_compte_bancaire").select("compte_bancaire_id").eq("facture_id", id).maybeSingle(),
  ]);
  const actifs = comptesActifs(comptesBancaires);
  const nomParId = new Map(comptesBancaires.map((c) => [c.id, nomCompte(c)]));
  const compteChoisi = (choix as { compte_bancaire_id: string } | null)?.compte_bancaire_id ?? null;
  if (!data) notFound();
  const f = data as FactureAvecPaiements;
  const paiements = (pData ?? []) as Paiement[];
  const jour = aujourdhui();
  const etat = etatFacture(f, jour);
  const partage = f.statut === "emise" ? await etatPartage("facture", f.id) : null;
  const reste = resteDu(f);
  const titre = f.type === "avoir" ? "Avoir" : f.est_acompte ? "Facture d'acompte" : "Facture";

  if (f.statut === "brouillon") {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="titre mr-auto">{titre} brouillon</h1>
          <Link href={`/imprimer/facture/${f.id}`} target="_blank" className="btn" aria-label="Aperçu (nouvel onglet)">Aperçu</Link>
        </div>
        {f.type === "avoir" && (
          <p className="carte text-sm">Avoir lié à une facture émise : ajustez les lignes au montant à créditer (montants positifs).</p>
        )}
        {peutEcrire ? (
          <>
            <FormFacture action={modifierFacture.bind(null, f.id)} clients={clients} franchise={entreprise.regime_tva === "franchise"} articles={articles} facture={f} comptesBancaires={actifs} compteChoisi={compteChoisi} />
            <div className="carte">
              <h2 className="mb-2 font-medium">Émettre</h2>
              <p className="mb-2 text-sm text-discret">
                L'émission attribue un numéro définitif et fige le document. Toute correction passera ensuite par un avoir.
              </p>
              <FormulaireAction action={emettreFacture.bind(null, f.id)} libelle={`Émettre ${titre.toLowerCase()} (${eur(f.total_ttc)})`} confirmation="Émettre définitivement ce document ? Il recevra son numéro et ne sera plus modifiable (correction uniquement par avoir).">
                <label className="etiquette" htmlFor="date_emission">Date d'émission</label>
                <input id="date_emission" name="date_emission" type="date" defaultValue={jour} className="champ w-auto" />
              </FormulaireAction>
            </div>
            <FormulaireAction action={supprimerBrouillon.bind(null, f.id)} libelle="Supprimer le brouillon" variante="danger" confirmation="Supprimer définitivement ce brouillon ?">{null}</FormulaireAction>
          </>
        ) : (
          <p className="carte text-sm">Accès en lecture seule.</p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="titre">{titre} {f.numero}</h1>
        <span className={`pastille ${COULEUR_ETAT[etat]}`}>{LIBELLE_ETAT[etat]}</span>
        <div className="ml-auto flex flex-wrap gap-2">
          {peutEcrire && <BoutonEnvoyer type="facture" id={f.id} libelle={f.type === "avoir" ? "Envoyer l'avoir" : "Envoyer"} />}
          <a href={`/api/facturx/${f.id}?dl=1`} className="btn" title="PDF/A-3 avec données structurées EN 16931 : le format de la facture électronique">
            Télécharger (Factur-X)
          </a>
          <a href={`/api/facturx/${f.id}?format=xml`} className="btn" title="Données structurées seules (XML CII), pour un logiciel ou une plateforme de facturation" aria-label="Télécharger le XML Factur-X">XML</a>
          <Link href={`/imprimer/facture/${f.id}`} target="_blank" className="btn" aria-label="Imprimer (nouvel onglet)">Imprimer</Link>
          {peutEcrire && (
            <FormulaireAction action={dupliquerFacture.bind(null, f.id)} libelle="Dupliquer" variante="normal">{null}</FormulaireAction>
          )}
          {peutEcrire && f.type === "facture" && (
            <FormulaireAction action={creerModeleDepuisFacture.bind(null, f.id)} libelle="Rendre récurrente" variante="normal" descriptionBouton="Créer une facturation récurrente à partir de cette facture">{null}</FormulaireAction>
          )}
          {peutEcrire && f.type === "facture" && (
            <FormulaireAction action={creerAvoir.bind(null, f.id)} libelle="Créer un avoir" variante="normal" confirmation="Créer un avoir (brouillon) sur cette facture ?">{null}</FormulaireAction>
          )}
        </div>
      </div>

      {partage?.envoye_le && (
        <p className="text-sm text-discret">
          Envoyée le {dateFr(jourParis(partage.envoye_le))}{partage.envoye_a && ` à ${partage.envoye_a}`}
          {partage.vu_le ? ` · consultée par le client (${partage.vues} fois)` : " · pas encore consultée"}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="carte"><p className="etiquette">Client</p><p>{f.client_snapshot?.nom}</p></div>
        <div className="carte"><p className="etiquette">Émise le / échéance</p><p>{dateFr(f.date_emission)} → {dateFr(f.date_echeance)}</p></div>
        <div className="carte"><p className="etiquette">Total TTC</p><p className="text-lg font-semibold">{eur(f.total_ttc)}</p></div>
        <div className="carte"><p className="etiquette">Reste dû</p><p className="text-lg font-semibold">{f.type === "facture" ? eur(reste) : "—"}</p></div>
      </div>

      <FactureElectronique supabase={supabase} entrepriseId={entreprise.id} factureId={f.id} sirenClient={f.client_snapshot?.siren ?? ""} peutEcrire={peutEcrire} />

      {f.type === "facture" && (
        <div className="carte space-y-3">
          <h2 className="font-medium">Encaissements</h2>
          <table className="tableau">
            <thead><tr><th>Date</th><th>Mode</th><th>Référence</th>{comptesBancaires.length > 1 && <th>Compte</th>}<th className="num">Montant</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {paiements.map((p) => (
                <tr key={p.id}>
                  <td>{dateFr(p.date_paiement)}</td>
                  <td>{MODES[p.mode] ?? p.mode}</td>
                  <td>{p.reference}</td>
                  {comptesBancaires.length > 1 && <td className="text-xs">{nomParId.get(p.compte_bancaire_id ?? "") ?? "—"}</td>}
                  <td className="num">{eur(p.montant)}</td>
                  <td className="text-right">
                    {peutEcrire && (
                      <FormulaireAction action={supprimerPaiement.bind(null, p.id)} libelle="×" variante="normal" confirmation={`Supprimer l'encaissement de ${eur(p.montant)} du ${dateFr(p.date_paiement)} ?`} descriptionBouton={`Supprimer l'encaissement du ${dateFr(p.date_paiement)}`}>{null}</FormulaireAction>
                    )}
                  </td>
                </tr>
              ))}
              {paiements.length === 0 && <tr><td colSpan={comptesBancaires.length > 1 ? 6 : 5} className="text-discret">Aucun encaissement pour l'instant. Enregistrez-le ci-dessous, ou rapprochez le virement reçu depuis Banque.</td></tr>}
            </tbody>
          </table>
          {peutEcrire && reste > 0 && (
            <FormulaireAction action={ajouterPaiement.bind(null, f.id)} libelle="Enregistrer l'encaissement">
              <div className="grid gap-3 sm:grid-cols-4">
                <div>
                  <label className="etiquette" htmlFor="date_paiement">Date</label>
                  <input id="date_paiement" name="date_paiement" type="date" defaultValue={jour} className="champ" />
                </div>
                <div>
                  <label className="etiquette" htmlFor="montant">Montant</label>
                  <input id="montant" name="montant" inputMode="decimal" defaultValue={reste.toFixed(2)} className="champ" required />
                </div>
                <div>
                  <label className="etiquette" htmlFor="mode">Mode</label>
                  <select id="mode" name="mode" defaultValue="virement" className="champ">
                    {Object.entries(MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
                <div>
                  <label className="etiquette" htmlFor="reference">Référence</label>
                  <input id="reference" name="reference" className="champ" />
                </div>
                {actifs.length > 1 && (
                  <div>
                    <label className="etiquette" htmlFor="compte_bancaire_id">Compte encaissé</label>
                    <select id="compte_bancaire_id" name="compte_bancaire_id" defaultValue={actifs.some((c) => c.id === compteChoisi) ? compteChoisi ?? "" : actifs[0].id} className="champ">
                      {actifs.map((c) => <option key={c.id} value={c.id}>{nomCompte(c)}</option>)}
                    </select>
                  </div>
                )}
              </div>
            </FormulaireAction>
          )}
          {etat === "en_retard" && peutEcrire && (() => {
            const jours = Math.floor((Date.parse(jour) - Date.parse(String(f.date_echeance))) / 86_400_000);
            const n = niveauDu(jours);
            return (
              <div className="flex flex-wrap items-center gap-2 border-t border-bord pt-3 text-sm">
                <span className="text-danger">Échue depuis le {dateFr(f.date_echeance)} ({jours} j).</span>
                {f.derniere_relance && <span className="text-discret">Dernière relance : {dateFr(f.derniere_relance)}.</span>}
                {n > 0 && <BoutonRelancer factureId={f.id} niveau={n as 1 | 2 | 3} libelle={`Relancer — ${PALIERS[n as 1 | 2 | 3].nom.toLowerCase()}`} />}
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}
