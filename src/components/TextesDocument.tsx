import { LIBELLE_MODE_REGLEMENT, MODES_REGLEMENT } from "@/lib/identite";

/** Valeurs initiales des textes d'un document (réglages de l'entreprise à la création, sinon celles du document). */
export type TextesInitiaux = {
  texte_intro: string;
  texte_conclusion: string;
  escompte_taux?: number;
  escompte_jours?: number;
  mode_reglement?: string;
};

/** Introduction (avant le détail) ou conclusion (après les totaux) d'un devis ou d'une facture. */
export function ChampTexteDocument({ nom, label, valeur, aide }: { nom: "texte_intro" | "texte_conclusion"; label: string; valeur: string; aide: string }) {
  return (
    <div>
      <label className="etiquette" htmlFor={nom}>{label}</label>
      <textarea id={nom} name={nom} rows={2} maxLength={2000} defaultValue={valeur} className="champ" aria-describedby={`${nom}-aide`} />
      <p id={`${nom}-aide`} className="mt-1 text-xs text-discret">{aide}</p>
    </div>
  );
}

/** Conditions de paiement propres à la facture : mode de règlement préféré et escompte (mention toujours imprimée). */
export function ConditionsPaiementDocument({ valeurs }: { valeurs: TextesInitiaux }) {
  return (
    <fieldset className="grid gap-3 sm:grid-cols-3">
      <legend className="etiquette sm:col-span-3">Conditions de paiement</legend>
      <div>
        <label className="etiquette" htmlFor="mode_reglement">Mode de règlement préféré</label>
        <select id="mode_reglement" name="mode_reglement" defaultValue={valeurs.mode_reglement ?? ""} className="champ">
          {MODES_REGLEMENT.map((m) => (
            <option key={m} value={m}>{m ? LIBELLE_MODE_REGLEMENT[m].replace(/^./, (c) => c.toUpperCase()) : LIBELLE_MODE_REGLEMENT[m]}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="etiquette" htmlFor="escompte_taux">Escompte (%)</label>
        <input id="escompte_taux" name="escompte_taux" type="number" min={0} max={20} step="0.01" defaultValue={Number(valeurs.escompte_taux ?? 0)} className="champ" />
      </div>
      <div>
        <label className="etiquette" htmlFor="escompte_jours">Si paiement sous (jours)</label>
        <input id="escompte_jours" name="escompte_jours" type="number" min={0} max={365} step="1" defaultValue={Number(valeurs.escompte_jours ?? 0)} className="champ" />
      </div>
    </fieldset>
  );
}
