import { ChoixClient } from "@/components/ChoixClient";
import { DocumentContexte } from "@/components/DocumentContexte";
import { EditeurLignes, type Article } from "@/components/EditeurLignes";
import { FormulaireAction } from "@/components/FormulaireAction";
import { ChampTexteDocument, type TextesInitiaux } from "@/components/TextesDocument";
import { aujourdhui } from "@/lib/format";
import type { Client, Devis, EtatAction } from "@/lib/types";

type Props = {
  action: (e: EtatAction, fd: FormData) => Promise<EtatAction>;
  clients: Client[];
  franchise: boolean;
  articles: Article[];
  clientPreselectionne?: string;
  devis?: Devis;
  /** Textes par défaut de l'entreprise (nouveau devis). */
  defauts?: TextesInitiaux;
};

export function FormDevis({ action, clients, franchise, devis, articles, clientPreselectionne, defauts }: Props) {
  const textes: TextesInitiaux = devis
    ? { texte_intro: devis.texte_intro ?? "", texte_conclusion: devis.texte_conclusion ?? "" }
    : defauts ?? { texte_intro: "", texte_conclusion: "" };
  return (
    <FormulaireAction action={action} className="carte space-y-3" libelle={devis ? "Enregistrer" : "Créer le devis"}>
      <DocumentContexte initiales={devis?.lignes ?? []} franchise={franchise}>
      <div className="grid gap-3 sm:grid-cols-4">
        <ChoixClient clients={clients} valeur={devis?.client_id ?? clientPreselectionne} />
        <div>
          <label className="etiquette" htmlFor="date_devis">Date</label>
          <input id="date_devis" name="date_devis" type="date" defaultValue={devis?.date_devis ?? aujourdhui()} className="champ" />
        </div>
        <div>
          <label className="etiquette" htmlFor="validite_jours">Validité (jours)</label>
          <input id="validite_jours" name="validite_jours" type="number" min={1} max={365} defaultValue={devis?.validite_jours ?? 30} className="champ" />
        </div>
        <div>
          <label className="etiquette" htmlFor="statut">Statut</label>
          <select id="statut" name="statut" defaultValue={devis?.statut ?? "brouillon"} className="champ">
            <option value="brouillon">Brouillon</option>
            <option value="envoye">Envoyé</option>
            <option value="accepte">Accepté</option>
            <option value="refuse">Refusé</option>
          </select>
        </div>
      </div>
      <div>
        <label className="etiquette" htmlFor="objet">Objet</label>
        <input id="objet" name="objet" defaultValue={devis?.objet ?? ""} className="champ" />
      </div>
      <ChampTexteDocument nom="texte_intro" label="Introduction" valeur={textes.texte_intro} aide="Imprimée avant le détail (texte par défaut réglé dans Paramètres)." />
      <EditeurLignes articles={articles} />
      <div>
        <label className="etiquette" htmlFor="notes">Conditions / notes</label>
        <textarea id="notes" name="notes" rows={2} defaultValue={devis?.notes ?? ""} className="champ" />
      </div>
      <ChampTexteDocument nom="texte_conclusion" label="Conclusion" valeur={textes.texte_conclusion} aide="Imprimée après les totaux. Les mentions légales obligatoires s'ajoutent toujours." />
      </DocumentContexte>
    </FormulaireAction>
  );
}
