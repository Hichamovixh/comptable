import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FormulaireAction } from "@/components/FormulaireAction";
import { dateFr } from "@/lib/format";
import { configurationPA } from "@/lib/pa";
import { CODES_STATUT_PA, LIBELLES_STATUT_PA, statutFinal, type StatutPA } from "@/lib/pa/types";
import { actualiserStatutPA, transmettreFacturePA } from "../pa-actions";

type Transmission = {
  id: string;
  fournisseur: string;
  identifiant_pa: string | null;
  statut: StatutPA;
  statut_le: string;
  historique: { statut: StatutPA; le: string; message?: string }[];
  derniere_erreur: string | null;
  created_at: string;
};

const COULEURS: Partial<Record<StatutPA, string>> = {
  approuvee: "border-succes text-succes",
  encaissee: "border-succes text-succes",
  paiement_transmis: "border-succes text-succes",
  refusee: "border-danger text-danger",
  rejetee: "border-danger text-danger",
  en_litige: "border-danger text-danger",
  suspendue: "border-danger text-danger",
  a_deposer: "border-accent text-accent",
};

function horodatage(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${dateFr(iso.slice(0, 10))} ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" })}`;
}

function libelle(s: StatutPA): string {
  const code = CODES_STATUT_PA[s];
  return code ? `${LIBELLES_STATUT_PA[s]} (${code})` : LIBELLES_STATUT_PA[s];
}

/** Bloc « Facture électronique » d'une facture émise : transmission à la plateforme agréée, statut et historique. */
export async function FactureElectronique({
  supabase,
  entrepriseId,
  factureId,
  sirenClient,
  peutEcrire,
}: {
  supabase: SupabaseClient;
  entrepriseId: string;
  factureId: string;
  sirenClient: string;
  peutEcrire: boolean;
}) {
  const [{ data: p }, { data: t, error }] = await Promise.all([
    supabase.from("pa_parametres").select("active").eq("entreprise_id", entrepriseId).maybeSingle(),
    supabase
      .from("pa_transmissions")
      .select("id, fournisseur, identifiant_pa, statut, statut_le, historique, derniere_erreur, created_at")
      .eq("facture_id", factureId)
      .order("created_at", { ascending: false }),
  ]);
  if (error) throw new Error(error.message);
  const transmissions = (t ?? []) as Transmission[];
  const active = Boolean((p as { active: boolean } | null)?.active);
  const config = configurationPA();
  const courante = transmissions[0];
  const sansSiren = !/^\d{9}$/.test(sirenClient.replace(/\s/g, ""));
  const peutTransmettre = peutEcrire && active && config.configure && !sansSiren && (!courante || courante.statut === "rejetee" || courante.statut === "a_deposer");
  const libelleBouton = !courante ? "Transmettre à la plateforme agréée" : courante.statut === "a_deposer" ? "Réessayer la transmission" : "Renvoyer (nouvelle transmission)";

  return (
    <section className="carte space-y-3" aria-labelledby="facture-electronique">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="facture-electronique" className="mr-auto font-medium">Facture électronique</h2>
        {courante && <span className={`pastille ${COULEURS[courante.statut] ?? ""}`}>{libelle(courante.statut)}</span>}
      </div>

      {!config.configure && <p className="text-sm text-discret">{config.raison}.</p>}
      {config.configure && config.fournisseur.simulation && (
        <p className="text-sm text-discret">Mode simulation : aucune facture n'est réellement transmise.</p>
      )}
      {!active && (
        <p className="text-sm text-discret">
          La transmission par une plateforme agréée n'est pas activée pour cette entreprise.{" "}
          <Link href="/parametres#facture-electronique" className="text-accent hover:underline">Activer dans Paramètres</Link>
        </p>
      )}
      {sansSiren && !courante && (
        <p className="text-sm text-discret">
          Client sans SIREN (particulier ou entreprise étrangère) : cette facture n'est pas une facture électronique entre
          entreprises françaises ; ses données relèvent de l'e-reporting.
        </p>
      )}

      {courante && (
        <div className="space-y-2 text-sm">
          <p>
            Transmise le {horodatage(courante.created_at)}
            {courante.identifiant_pa && <> · identifiant plateforme <code className="text-xs">{courante.identifiant_pa}</code></>}
            {" · "}dernier statut le {horodatage(courante.statut_le)}
          </p>
          {courante.derniere_erreur && <p className="text-danger" role="status">{courante.derniere_erreur}</p>}
          <div className="overflow-x-auto">
            <table className="tableau">
              <thead><tr><th>Date</th><th>Statut</th><th>Détail</th></tr></thead>
              <tbody>
                {[...courante.historique].sort((a, b) => a.le.localeCompare(b.le)).map((h, i) => (
                  <tr key={`${h.statut}-${h.le}-${i}`}>
                    <td className="whitespace-nowrap">{horodatage(h.le)}</td>
                    <td>{LIBELLES_STATUT_PA[h.statut] ?? h.statut}</td>
                    <td className="text-discret">{h.message ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {transmissions.length > 1 && (
            <p className="text-xs text-discret">{transmissions.length - 1} transmission(s) antérieure(s) rejetée(s).</p>
          )}
        </div>
      )}

      {peutEcrire && (
        <div className="flex flex-wrap gap-2">
          {peutTransmettre && (
            <FormulaireAction
              action={transmettreFacturePA.bind(null, factureId)}
              libelle={libelleBouton}
              confirmation="Transmettre cette facture à votre client par la plateforme agréée ? Elle ne pourra être renvoyée qu'en cas de rejet."
            >
              {null}
            </FormulaireAction>
          )}
          {courante && courante.identifiant_pa && !statutFinal(courante.statut) && config.configure && (
            <FormulaireAction action={actualiserStatutPA.bind(null, courante.id)} libelle="Actualiser le statut" variante="normal">{null}</FormulaireAction>
          )}
        </div>
      )}
    </section>
  );
}
