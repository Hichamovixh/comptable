import { ChoixClient } from "@/components/ChoixClient";
import { DocumentContexte } from "@/components/DocumentContexte";
import { EditeurLignes, type Article } from "@/components/EditeurLignes";
import { FormulaireAction } from "@/components/FormulaireAction";
import type { Client, EtatAction, Facture } from "@/lib/types";

type Props = {
  action: (e: EtatAction, fd: FormData) => Promise<EtatAction>;
  clients: Client[];
  franchise: boolean;
  articles: Article[];
  clientPreselectionne?: string;
  facture?: Facture;
};

export function FormFacture({ action, clients, franchise, facture, articles, clientPreselectionne }: Props) {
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
      <EditeurLignes articles={articles} />
      <div>
        <label className="etiquette" htmlFor="notes">Notes</label>
        <textarea id="notes" name="notes" rows={2} defaultValue={facture?.notes ?? ""} className="champ" />
      </div>
      </DocumentContexte>
    </FormulaireAction>
  );
}
