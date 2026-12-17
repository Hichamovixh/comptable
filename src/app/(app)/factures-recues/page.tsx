import type { Metadata } from "next";
import Link from "next/link";
import { EtatVide } from "@/components/EtatVide";
import { FormulaireAction } from "@/components/FormulaireAction";
import { contexte } from "@/lib/auth";
import { dateFr, eur } from "@/lib/format";
import { configurationPA } from "@/lib/pa";
import { recevoirDemonstration } from "./actions";
import { COULEURS_TRAITEMENT, LIBELLES_TRAITEMENT, type StatutTraitement } from "./libelles";

export const metadata: Metadata = { title: "Factures reçues" };

type Ligne = {
  id: string;
  fournisseur_nom: string;
  numero: string;
  type_document: string;
  date_emission: string | null;
  date_echeance: string | null;
  total_ttc: number | null;
  devise: string;
  statut: StatutTraitement;
  recue_le: string;
};

const FILTRES: { cle: string; libelle: string }[] = [
  { cle: "a_traiter", libelle: "À traiter" },
  { cle: "acceptee", libelle: "Acceptées" },
  { cle: "refusee", libelle: "Refusées" },
  { cle: "toutes", libelle: "Toutes" },
];

export default async function PageFacturesRecues(props: PageProps<"/factures-recues">) {
  const sp = await props.searchParams;
  const filtre = FILTRES.some((f) => f.cle === sp.statut) ? String(sp.statut) : "a_traiter";
  const { supabase, entreprise, peutEcrire } = await contexte();
  let requete = supabase
    .from("factures_recues")
    .select("id, fournisseur_nom, numero, type_document, date_emission, date_echeance, total_ttc, devise, statut, recue_le")
    .eq("entreprise_id", entreprise.id)
    .order("recue_le", { ascending: false })
    .limit(500);
  if (filtre !== "toutes") requete = requete.eq("statut", filtre);
  const [{ data, error }, { data: p }] = await Promise.all([
    requete,
    supabase.from("pa_parametres").select("active").eq("entreprise_id", entreprise.id).maybeSingle(),
  ]);
  if (error) throw new Error(error.message);
  const lignes = (data ?? []) as Ligne[];
  const active = Boolean((p as { active: boolean } | null)?.active);
  const config = configurationPA();
  const simulation = config.configure && config.fournisseur.simulation;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="titre mr-auto">Factures reçues</h1>
        {peutEcrire && simulation && active && (
          <FormulaireAction action={recevoirDemonstration} libelle="Recevoir des factures de démonstration" variante="normal">{null}</FormulaireAction>
        )}
      </div>
      <p className="text-sm text-discret">
        Factures électroniques de vos fournisseurs, reçues par la plateforme agréée. Acceptez-les pour créer la dépense
        (justificatif joint), ou refusez-les en indiquant le motif : le fournisseur en est informé.{" "}
        <Link href="/aide#plateforme-agreee" className="text-accent hover:underline">En savoir plus</Link>
      </p>
      {!active && (
        <p className="carte text-sm">
          La réception par une plateforme agréée n'est pas activée.{" "}
          <Link href="/parametres#facture-electronique" className="text-accent hover:underline">Activer dans Paramètres</Link>
          {!config.configure && <> — {config.raison}.</>}
        </p>
      )}
      <nav aria-label="Filtrer par statut" className="flex flex-wrap gap-2">
        {FILTRES.map((f) => (
          <Link key={f.cle} href={`/factures-recues?statut=${f.cle}`} className={f.cle === filtre ? "btn-primaire" : "btn"} aria-current={f.cle === filtre ? "page" : undefined}>
            {f.libelle}
          </Link>
        ))}
      </nav>
      {lignes.length === 0 ? (
        <EtatVide titre={filtre === "a_traiter" ? "Aucune facture à traiter" : "Aucune facture reçue"} aide="plateforme-agreee">
          Les factures que vos fournisseurs vous adressent par la facture électronique arriveront ici automatiquement.
        </EtatVide>
      ) : (
        <div className="carte overflow-x-auto">
          <table className="tableau">
            <thead>
              <tr><th>Reçue le</th><th>Fournisseur</th><th>N°</th><th>Émise le</th><th>Échéance</th><th className="num">TTC</th><th>Statut</th></tr>
            </thead>
            <tbody>
              {lignes.map((l) => (
                <tr key={l.id}>
                  <td>{dateFr(l.recue_le.slice(0, 10))}</td>
                  <td>
                    <Link href={`/factures-recues/${l.id}`} className="text-accent hover:underline">{l.fournisseur_nom}</Link>
                    {l.type_document === "381" && <span className="ml-1 text-xs text-discret">(avoir)</span>}
                  </td>
                  <td>{l.numero}</td>
                  <td>{dateFr(l.date_emission)}</td>
                  <td>{dateFr(l.date_echeance)}</td>
                  <td className="num">{l.total_ttc === null ? "—" : l.devise !== "EUR" ? `${l.total_ttc.toFixed(2)} ${l.devise}` : eur(l.total_ttc)}</td>
                  <td><span className={`pastille ${COULEURS_TRAITEMENT[l.statut]}`}>{LIBELLES_TRAITEMENT[l.statut]}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
