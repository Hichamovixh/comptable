import Link from "next/link";
import { FormulaireAction } from "@/components/FormulaireAction";
import { contexte } from "@/lib/auth";
import { enregistrerSociete } from "./actions";
import { SectionFactureElectronique } from "./SectionFactureElectronique";

function Champ(props: { nom: string; label: string; valeur?: string | number; type?: string; requis?: boolean; aide?: string }) {
  return (
    <div>
      <label className="etiquette" htmlFor={props.nom}>{props.label}</label>
      <input
        id={props.nom}
        name={props.nom}
        type={props.type ?? "text"}
        defaultValue={props.valeur ?? ""}
        required={props.requis}
        step={props.type === "number" ? "any" : undefined}
        className="champ"
        aria-describedby={props.aide ? `${props.nom}-aide` : undefined}
      />
      {props.aide && <p id={`${props.nom}-aide`} className="mt-1 text-xs text-discret">{props.aide}</p>}
    </div>
  );
}

export default async function PageParametres() {
  const { supabase, entreprise: s, estAdmin } = await contexte();
  const annee = new Date().getFullYear();
  const champs = (
    <>
        <div className="grid gap-3 sm:grid-cols-3">
          <Champ nom="raison_sociale" label="Raison sociale" valeur={s.raison_sociale} requis />
          <Champ nom="forme_juridique" label="Forme juridique" valeur={s.forme_juridique ?? "SASU"} />
          <Champ nom="capital" label="Capital social (€)" type="number" valeur={s.capital ?? 1000} requis />
          <Champ nom="siren" label="SIREN" valeur={s.siren} requis aide="9 chiffres, sur votre extrait Kbis ou avis de situation Insee." />
          <Champ nom="rcs_ville" label="RCS (ville du greffe)" valeur={s.rcs_ville} />
          <Champ nom="tva_intra" label="N° TVA intracommunautaire" valeur={s.tva_intra} />
          <Champ nom="code_ape" label="Code APE/NAF" valeur={s.code_ape} />
          <div>
            <label className="etiquette" htmlFor="regime_fiscal">Imposition des bénéfices</label>
            <select id="regime_fiscal" name="regime_fiscal" defaultValue={s.regime_fiscal ?? "is"} className="champ">
              <option value="is">Impôt sur les sociétés (IS)</option>
              <option value="ir">Impôt sur le revenu (EI, option IR)</option>
            </select>
          </div>
          <Champ nom="adresse" label="Adresse du siège" valeur={s.adresse} />
          <Champ nom="code_postal" label="Code postal" valeur={s.code_postal} />
          <Champ nom="ville" label="Ville" valeur={s.ville} />
          <Champ nom="email" label="Email" type="email" valeur={s.email} />
          <Champ nom="telephone" label="Téléphone" valeur={s.telephone} />
          <Champ nom="iban" label="IBAN" valeur={s.iban} aide="Imprimé sur les factures avec un QR code de virement." />
          <Champ nom="bic" label="BIC" valeur={s.bic} />
          <div />
          <div>
            <label className="etiquette" htmlFor="regime_tva">Régime de TVA</label>
            <select id="regime_tva" name="regime_tva" defaultValue={s.regime_tva ?? "reel_simplifie"} className="champ">
              <option value="franchise">Franchise en base (art. 293 B)</option>
              <option value="reel_simplifie">Réel simplifié (CA12 annuelle + acomptes)</option>
              <option value="reel_normal">Réel normal (CA3 mensuelle)</option>
            </select>
          </div>
          <label className="flex items-center gap-2 pt-5 text-sm">
            <input type="checkbox" name="tva_sur_debits" defaultChecked={s.tva_sur_debits ?? false} />
            Option pour la TVA sur les débits
          </label>
          <div />
          <Champ nom="debut_exercice" label="Début d'exercice" type="date" valeur={s.debut_exercice ?? `${annee}-01-01`} requis />
          <Champ nom="fin_exercice" label="Fin d'exercice" type="date" valeur={s.fin_exercice ?? `${annee}-12-31`} requis />
          <Champ nom="delai_paiement_jours" label="Délai de paiement (jours, max 60)" type="number" valeur={s.delai_paiement_jours ?? 30} />
          <Champ nom="taux_penalites" label="Pénalités de retard" valeur={s.taux_penalites ?? "3 fois le taux d'intérêt légal"} />
          <Champ nom="prefixe_devis" label="Préfixe devis" valeur={s.prefixe_devis ?? "DE"} />
          <Champ nom="prefixe_facture" label="Préfixe factures" valeur={s.prefixe_facture ?? "FA"} aide="Ne plus changer après la 1re facture de l'année." />
        </div>
        <div className="mt-3">
          <label className="etiquette" htmlFor="mentions_libres">Mentions libres (pied de document)</label>
          <textarea id="mentions_libres" name="mentions_libres" rows={2} defaultValue={s.mentions_libres ?? ""} className="champ" />
        </div>
    </>
  );

  return (
    <div className="space-y-4">
      <h1 className="titre">Paramètres de la société</h1>
      <p className="text-sm text-discret">
        Ces informations figurent sur vos devis et factures (mentions obligatoires).{" "}
        <Link href="/aide#demarrer" className="text-accent hover:underline">Que mettre dans chaque champ ?</Link>
      </p>
      {!estAdmin && <p className="carte text-sm">Lecture seule : seuls les administrateurs modifient ces paramètres.</p>}
      {estAdmin ? (
        <FormulaireAction action={enregistrerSociete} className="carte" libelle="Enregistrer les paramètres">
          {champs}
        </FormulaireAction>
      ) : (
        // Lecture seule : champs désactivés, pas de bouton Enregistrer
        <fieldset disabled className="carte">{champs}</fieldset>
      )}
      <SectionFactureElectronique supabase={supabase} entrepriseId={s.id} siren={s.siren} estAdmin={estAdmin} />
    </div>
  );
}
