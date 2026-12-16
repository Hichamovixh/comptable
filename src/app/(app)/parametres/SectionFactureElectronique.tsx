import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FormulaireAction } from "@/components/FormulaireAction";
import { configurationPA } from "@/lib/pa";
import { enregistrerParametresPA, verifierAnnuairePA } from "./pa-actions";

/** Paramètres « Facture électronique » : raccordement à la plateforme agréée (réception et émission). */
export async function SectionFactureElectronique({
  supabase,
  entrepriseId,
  siren,
  estAdmin,
}: {
  supabase: SupabaseClient;
  entrepriseId: string;
  siren: string;
  estAdmin: boolean;
}) {
  const { data } = await supabase.from("pa_parametres").select("active, adresse_electronique").eq("entreprise_id", entrepriseId).maybeSingle();
  const p = (data as { active: boolean; adresse_electronique: string } | null) ?? { active: false, adresse_electronique: "" };
  const config = configurationPA();
  const champs = (
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="active" defaultChecked={p.active} />
        Recevoir et émettre mes factures électroniques par la plateforme agréée
      </label>
      <div className="max-w-md">
        <label className="etiquette" htmlFor="adresse_electronique">Adresse de facturation électronique</label>
        <input
          id="adresse_electronique"
          name="adresse_electronique"
          defaultValue={p.adresse_electronique || siren}
          className="champ"
          maxLength={100}
          aria-describedby="adresse_electronique-aide"
        />
        <p id="adresse_electronique-aide" className="mt-1 text-xs text-discret">
          Identifiant déclaré dans l'annuaire : en général votre SIREN (ou SIREN_SIRET pour un établissement). Les factures
          adressées à cet identifiant arrivent dans « Factures reçues ».
        </p>
      </div>
    </div>
  );

  return (
    <section id="facture-electronique" className="carte scroll-mt-20 space-y-3" aria-labelledby="facture-electronique-titre">
      <h2 id="facture-electronique-titre" className="font-medium">Facture électronique</h2>
      <p className="text-sm text-discret">
        Réception obligatoire depuis le 1er septembre 2026, émission obligatoire pour les PME et micro-entreprises au 1er
        septembre 2027.{" "}
        <Link href="/aide#plateforme-agreee" className="text-accent hover:underline">Comment ça marche ?</Link>
      </p>
      <p className="text-sm">
        Plateforme : {config.configure ? <strong>{config.fournisseur.libelle}</strong> : <span className="text-danger">{config.raison}</span>}
      </p>
      {estAdmin ? (
        <>
          <FormulaireAction action={enregistrerParametresPA} libelle="Enregistrer les réglages de facture électronique">{champs}</FormulaireAction>
          {config.configure && <FormulaireAction action={verifierAnnuairePA} libelle="Vérifier ma présence dans l'annuaire" variante="normal">{null}</FormulaireAction>}
        </>
      ) : (
        <fieldset disabled>{champs}</fieldset>
      )}
    </section>
  );
}
