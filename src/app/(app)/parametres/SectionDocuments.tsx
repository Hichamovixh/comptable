import type { SupabaseClient } from "@supabase/supabase-js";
import { FormulaireAction } from "@/components/FormulaireAction";
import {
  ACCEPT_LOGO,
  CONTRASTE_MINIMAL,
  LIBELLE_MODE_REGLEMENT,
  MODES_REGLEMENT,
  PALETTE_ACCENT,
  contrasteSurBlanc,
  versionLogo,
} from "@/lib/identite";
import { lireIdentite } from "@/lib/identite-serveur";
import { enregistrerPresentation, envoyerLogo, supprimerLogo } from "./documents-actions";

function ZoneTexte(props: { nom: string; label: string; valeur: string; aide?: string }) {
  return (
    <div>
      <label className="etiquette" htmlFor={props.nom}>{props.label}</label>
      <textarea
        id={props.nom}
        name={props.nom}
        rows={2}
        maxLength={2000}
        defaultValue={props.valeur}
        className="champ"
        aria-describedby={props.aide ? `${props.nom}-aide` : undefined}
      />
      {props.aide && <p id={`${props.nom}-aide`} className="mt-1 text-xs text-discret">{props.aide}</p>}
    </div>
  );
}

/**
 * Paramètres « Présentation des documents » : logo, couleur d'accent (documents seulement, jamais l'interface),
 * textes par défaut des devis et factures, conditions de paiement et pied de page libre.
 */
export async function SectionDocuments({
  supabase,
  entrepriseId,
  mentionsLibres,
  estAdmin,
}: {
  supabase: SupabaseClient;
  entrepriseId: string;
  mentionsLibres: string;
  estAdmin: boolean;
}) {
  const i = await lireIdentite(supabase, entrepriseId);
  const personnalisee = i.couleur_accent && !PALETTE_ACCENT.some((c) => c.hex === i.couleur_accent) ? i.couleur_accent : "";

  const presentation = (
    <div className="space-y-4">
      <fieldset>
        <legend className="etiquette">Couleur d'accent (titres, filets et total des documents)</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          <label className="flex cursor-pointer items-center gap-2 rounded-md border border-bord px-2 py-1 text-sm">
            <input type="radio" name="couleur" value="" defaultChecked={!i.couleur_accent} />
            <span aria-hidden className="inline-block h-4 w-4 rounded-sm border border-bord bg-black" />
            Noir (sans couleur)
          </label>
          {PALETTE_ACCENT.map((c) => (
            <label key={c.hex} className="flex cursor-pointer items-center gap-2 rounded-md border border-bord px-2 py-1 text-sm">
              <input type="radio" name="couleur" value={c.hex} defaultChecked={i.couleur_accent === c.hex} />
              <span aria-hidden className="inline-block h-4 w-4 rounded-sm" style={{ background: c.hex }} />
              {c.nom}
              <span className="sr-only"> (contraste {contrasteSurBlanc(c.hex).toFixed(1).replace(".", ",")}:1)</span>
            </label>
          ))}
          <label className="flex cursor-pointer items-center gap-2 rounded-md border border-bord px-2 py-1 text-sm">
            <input type="radio" name="couleur" value="personnalisee" defaultChecked={Boolean(personnalisee)} />
            Autre :
          </label>
          <div className="flex items-center gap-2">
            <label className="sr-only" htmlFor="couleur_perso">Code couleur personnalisé (hexadécimal)</label>
            <input
              id="couleur_perso"
              name="couleur_perso"
              defaultValue={personnalisee}
              placeholder="#1e3a8a"
              maxLength={7}
              pattern="#?[0-9A-Fa-f]{3}([0-9A-Fa-f]{3})?"
              className="champ w-28"
              aria-describedby="couleur-aide"
            />
          </div>
        </div>
        <p id="couleur-aide" className="mt-1 text-xs text-discret">
          Code hexadécimal accepté si le contraste sur fond blanc atteint {CONTRASTE_MINIMAL.toString().replace(".", ",")}:1 (lisibilité).
          La couleur s'applique aux devis et factures (PDF, impression, lien client, emails), pas à l'application.
        </p>
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <ZoneTexte nom="intro_devis" label="Introduction des devis" valeur={i.intro_devis} aide="Après l'objet, avant le détail. Ex. : « Suite à notre échange, voici notre proposition. »" />
        <ZoneTexte nom="conclusion_devis" label="Conclusion des devis" valeur={i.conclusion_devis} aide="Après les totaux. Ex. : « Nous restons à votre disposition. »" />
        <ZoneTexte nom="intro_facture" label="Introduction des factures" valeur={i.intro_facture} />
        <ZoneTexte nom="conclusion_facture" label="Conclusion des factures" valeur={i.conclusion_facture} aide="Ex. : « Merci pour votre confiance. »" />
      </div>
      <p className="text-xs text-discret">
        Repris à la création de chaque devis et facture, puis modifiables document par document. Les mentions légales
        obligatoires (pénalités, indemnité de 40 €, escompte, TVA…) sont toujours imprimées et ne peuvent pas être retirées.
      </p>

      <fieldset className="grid gap-3 sm:grid-cols-3">
        <legend className="etiquette sm:col-span-3">Conditions de paiement par défaut des factures</legend>
        <div>
          <label className="etiquette" htmlFor="mode_reglement">Mode de règlement préféré</label>
          <select id="mode_reglement" name="mode_reglement" defaultValue={i.mode_reglement} className="champ">
            {MODES_REGLEMENT.map((m) => (
              <option key={m} value={m}>{m ? LIBELLE_MODE_REGLEMENT[m].replace(/^./, (c) => c.toUpperCase()) : LIBELLE_MODE_REGLEMENT[m]}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="etiquette" htmlFor="escompte_taux">Escompte pour paiement anticipé (%)</label>
          <input id="escompte_taux" name="escompte_taux" type="number" min={0} max={20} step="0.01" defaultValue={i.escompte_taux} className="champ" aria-describedby="escompte-aide" />
        </div>
        <div>
          <label className="etiquette" htmlFor="escompte_jours">Si paiement sous (jours)</label>
          <input id="escompte_jours" name="escompte_jours" type="number" min={0} max={365} step="1" defaultValue={i.escompte_jours} className="champ" aria-describedby="escompte-aide" />
        </div>
        <p id="escompte-aide" className="text-xs text-discret sm:col-span-3">
          0 % : « Pas d'escompte pour paiement anticipé » est imprimé (mention obligatoire). Le délai de paiement se règle ci-dessus.
        </p>
      </fieldset>

      <ZoneTexte
        nom="mentions_libres"
        label="Pied de page libre"
        valeur={mentionsLibres}
        aide="Imprimé sous les mentions légales (ex. : assurance professionnelle, agrément). Ne remplace aucune mention obligatoire."
      />
    </div>
  );

  return (
    <section id="documents" className="carte space-y-4" aria-labelledby="documents-titre">
      <h2 id="documents-titre" className="font-medium">Présentation des documents</h2>

      <div className="flex flex-wrap items-start gap-4">
        <div className="flex h-20 w-52 items-center justify-center rounded-md border border-dashed border-bord bg-white p-2">
          {i.logo_chemin ? (
            // Logo servi par /api/logo (session de l'utilisateur, RLS du stockage)
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/logo?v=${versionLogo(i.logo_maj)}`} alt="Logo actuel" className="max-h-16 max-w-48 object-contain" />
          ) : (
            <span className="text-xs text-discret">Aucun logo</span>
          )}
        </div>
        {estAdmin && (
          <div className="space-y-2">
            <FormulaireAction action={envoyerLogo} libelle={i.logo_chemin ? "Remplacer le logo" : "Envoyer le logo"} variante="normal">
              <label className="etiquette" htmlFor="logo">Logo (PNG ou JPEG, 2 Mo maximum)</label>
              <input id="logo" name="logo" type="file" accept={ACCEPT_LOGO} required className="text-sm" aria-describedby="logo-aide" />
              <p id="logo-aide" className="mt-1 max-w-md text-xs text-discret">
                Le fichier est vérifié puis converti (fond blanc, sans métadonnées, 1000 × 400 pixels au plus) pour rester
                conforme au format Factur-X (PDF/A-3).
              </p>
            </FormulaireAction>
            {i.logo_chemin && (
              <FormulaireAction action={supprimerLogo} libelle="Supprimer le logo" variante="danger" confirmation="Supprimer le logo de vos documents ?">
                {null}
              </FormulaireAction>
            )}
          </div>
        )}
      </div>

      {estAdmin ? (
        <FormulaireAction action={enregistrerPresentation} libelle="Enregistrer la présentation">
          {presentation}
        </FormulaireAction>
      ) : (
        <fieldset disabled>{presentation}</fieldset>
      )}
    </section>
  );
}
