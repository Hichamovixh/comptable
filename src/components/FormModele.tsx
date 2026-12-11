import { ChoixClient } from "@/components/ChoixClient";
import { DocumentContexte } from "@/components/DocumentContexte";
import { EditeurLignes, type Article } from "@/components/EditeurLignes";
import { FormulaireAction } from "@/components/FormulaireAction";
import { aujourdhui } from "@/lib/format";
import type { Client, EtatAction, Ligne } from "@/lib/types";

export type Modele = {
  id: string;
  client_id: string;
  nom: string;
  objet: string;
  nature: string;
  lignes: Ligne[];
  notes: string;
  frequence: "mensuel" | "trimestriel" | "annuel";
  jour: number;
  prochaine_date: string;
  fin: string | null;
  emettre_auto: boolean;
  envoyer_auto: boolean;
  actif: boolean;
  nb_generees: number;
  total_ht: number;
  total_ttc: number;
  derniere_facture_id: string | null;
  derniere_erreur: string | null;
};

type Props = {
  action: (e: EtatAction, fd: FormData) => Promise<EtatAction>;
  clients: Client[];
  articles: Article[];
  franchise: boolean;
  envoiDirect: boolean;
  modele?: Modele;
  clientPreselectionne?: string;
};

export function FormModele({ action, clients, articles, franchise, envoiDirect, modele, clientPreselectionne }: Props) {
  return (
    <FormulaireAction action={action} className="carte space-y-3" libelle={modele ? "Enregistrer" : "Créer la facturation récurrente"}>
      <DocumentContexte initiales={modele?.lignes ?? []} franchise={franchise}>
        <div className="grid gap-3 sm:grid-cols-4">
          <ChoixClient clients={clients} valeur={modele?.client_id ?? clientPreselectionne} />
          <div className="sm:col-span-2">
            <label className="etiquette" htmlFor="nom">Nom interne</label>
            <input id="nom" name="nom" defaultValue={modele?.nom ?? ""} placeholder="Ex. : Infogérance ACME" className="champ" />
          </div>
          <div>
            <label className="etiquette" htmlFor="frequence">Fréquence</label>
            <select id="frequence" name="frequence" defaultValue={modele?.frequence ?? "mensuel"} className="champ">
              <option value="mensuel">Tous les mois</option>
              <option value="trimestriel">Tous les trimestres</option>
              <option value="annuel">Tous les ans</option>
            </select>
          </div>
          <div>
            <label className="etiquette" htmlFor="jour">Jour de facturation (1-28)</label>
            <input id="jour" name="jour" type="number" min={1} max={28} defaultValue={modele?.jour ?? 1} className="champ" />
          </div>
          <div>
            <label className="etiquette" htmlFor="prochaine_date">Prochaine facture le</label>
            <input id="prochaine_date" name="prochaine_date" type="date" defaultValue={modele?.prochaine_date ?? aujourdhui()} className="champ" required />
          </div>
          <div>
            <label className="etiquette" htmlFor="fin">Fin (facultatif)</label>
            <input id="fin" name="fin" type="date" defaultValue={modele?.fin ?? ""} className="champ" />
          </div>
          <div>
            <label className="etiquette" htmlFor="nature">Nature</label>
            <select id="nature" name="nature" defaultValue={modele?.nature ?? "services"} className="champ">
              <option value="services">Prestations de services</option>
              <option value="biens">Livraison de biens</option>
              <option value="mixte">Mixte</option>
            </select>
          </div>
        </div>
        <div>
          <label className="etiquette" htmlFor="objet">Objet de la facture</label>
          <input id="objet" name="objet" defaultValue={modele?.objet ?? "Prestation — {periode}"} className="champ" />
          <p className="mt-1 text-xs text-discret">« {"{periode}"} » est remplacé automatiquement (ex. « décembre 2026 », « T1 2027 ») dans l'objet et les lignes.</p>
        </div>
        <EditeurLignes articles={articles} />
        <div>
          <label className="etiquette" htmlFor="notes">Notes</label>
          <textarea id="notes" name="notes" rows={2} defaultValue={modele?.notes ?? ""} className="champ" />
        </div>
        <fieldset className="space-y-1 rounded-md border border-bord p-3 text-sm">
          <legend className="px-1 text-xs font-medium text-discret">Automatisation</legend>
          <label className="flex items-start gap-2">
            <input type="checkbox" name="emettre_auto" defaultChecked={modele?.emettre_auto ?? true} className="mt-1" />
            <span>Émettre la facture automatiquement (sinon : brouillon à vérifier)</span>
          </label>
          <label className="flex items-start gap-2">
            <input type="checkbox" name="envoyer_auto" defaultChecked={modele?.envoyer_auto ?? false} className="mt-1" disabled={!envoiDirect} />
            <span>
              L'envoyer automatiquement au client par email avec le PDF
              {!envoiDirect && <span className="text-discret"> (nécessite l'envoi direct d'emails, non configuré)</span>}
            </span>
          </label>
        </fieldset>
      </DocumentContexte>
    </FormulaireAction>
  );
}
