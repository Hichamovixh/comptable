import { ChoixClient } from "@/components/ChoixClient";
import { DocumentContexte } from "@/components/DocumentContexte";
import { EditeurLignes, type Article } from "@/components/EditeurLignes";
import { FormulaireAction } from "@/components/FormulaireAction";
import { ChampTexteDocument, ConditionsPaiementDocument, type TextesInitiaux } from "@/components/TextesDocument";
import { formaterIban, nomCompte } from "@/lib/banque/comptes";
import type { Client, CompteBancaire, EtatAction, Facture } from "@/lib/types";

type Props = {
  action: (e: EtatAction, fd: FormData) => Promise<EtatAction>;
  clients: Client[];
  franchise: boolean;
  articles: Article[];
  clientPreselectionne?: string;
  facture?: Facture;
  /** Textes et conditions par défaut de l'entreprise (nouvelle facture). */
  defauts?: TextesInitiaux;
  /** Comptes bancaires actifs : choix du compte dont l'IBAN figure sur la facture (s'il y en a plusieurs) */
  comptesBancaires?: CompteBancaire[];
  compteChoisi?: string | null;
};

export function FormFacture({ action, clients, franchise, facture, articles, clientPreselectionne, defauts, comptesBancaires = [], compteChoisi }: Props) {
  const textes: TextesInitiaux = facture
    ? {
        texte_intro: facture.texte_intro ?? "",
        texte_conclusion: facture.texte_conclusion ?? "",
        escompte_taux: Number(facture.escompte_taux ?? 0),
        escompte_jours: Number(facture.escompte_jours ?? 0),
        mode_reglement: facture.mode_reglement ?? "",
      }
    : defauts ?? { texte_intro: "", texte_conclusion: "" };
  const avoir = facture?.type === "avoir";
  const defaut = comptesBancaires.find((c) => c.par_defaut);
  return (
    <FormulaireAction action={action} className="carte space-y-3" libelle={facture ? "Enregistrer le brouillon" : "Créer le brouillon"}>
      <DocumentContexte initiales={facture?.lignes ?? []} franchise={franchise}>
      <div className="grid gap-3 sm:grid-cols-4">
        <ChoixClient clients={clients} valeur={facture?.client_id ?? clientPreselectionne} />
        <div>
          <label className="etiquette" htmlFor="nature">Nature de l'opération</label>
          <select id="nature" name="nature" defaultValue={facture?.nature ?? "services"} className="champ">
            <option value="services">Prestations de services</option>
            <option value="biens">Livraison de biens</option>
            <option value="mixte">Mixte</option>
          </select>
        </div>
        <div>
          <label className="etiquette" htmlFor="date_prestation">Date / période de la prestation</label>
          <input id="date_prestation" name="date_prestation" placeholder="ex. novembre 2026" defaultValue={facture?.date_prestation ?? ""} className="champ" />
        </div>
        <div>
          <label className="etiquette" htmlFor="date_echeance">Échéance (sinon délai par défaut)</label>
          <input id="date_echeance" name="date_echeance" type="date" defaultValue={facture?.date_echeance ?? ""} className="champ" />
        </div>
      </div>
      <div>
        <label className="etiquette" htmlFor="objet">Objet</label>
        <input id="objet" name="objet" defaultValue={facture?.objet ?? ""} className="champ" />
      </div>
      <ChampTexteDocument nom="texte_intro" label="Introduction" valeur={textes.texte_intro} aide="Imprimée avant le détail (texte par défaut réglé dans Paramètres)." />
      {comptesBancaires.length > 1 && (
        <div>
          <label className="etiquette" htmlFor="compte_bancaire_id">Compte de règlement (IBAN et QR code imprimés sur la facture)</label>
          <select id="compte_bancaire_id" name="compte_bancaire_id" defaultValue={compteChoisi ?? ""} className="champ">
            <option value="">Compte par défaut{defaut ? ` — ${nomCompte(defaut)}${defaut.iban ? ` · ${formaterIban(defaut.iban)}` : ""}` : ""}</option>
            {comptesBancaires.filter((c) => !c.par_defaut).map((c) => (
              <option key={c.id} value={c.id}>{nomCompte(c)}{c.iban ? ` · ${formaterIban(c.iban)}` : " · sans IBAN"}</option>
            ))}
          </select>
        </div>
      )}
      <EditeurLignes articles={articles} />
      <div>
        <label className="etiquette" htmlFor="notes">Notes</label>
        <textarea id="notes" name="notes" rows={2} defaultValue={facture?.notes ?? ""} className="champ" />
      </div>
      <ChampTexteDocument nom="texte_conclusion" label="Conclusion" valeur={textes.texte_conclusion} aide="Imprimée après les totaux. Les mentions légales obligatoires s'ajoutent toujours en pied de page." />
      {!avoir && <ConditionsPaiementDocument valeurs={textes} />}
      </DocumentContexte>
    </FormulaireAction>
  );
}
