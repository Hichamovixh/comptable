import Link from "next/link";
import { FormulaireAction } from "@/components/FormulaireAction";
import { contexte } from "@/lib/auth";
import { ANNEE_BAREME, indemnitePeriode } from "@/lib/bareme-km";
import { aujourdhui, dateFr, eur } from "@/lib/format";
import { ajouterTrajet, ajouterVehicule, genererNote, supprimerTrajet } from "./actions";

type Vehicule = { id: string; nom: string; puissance_cv: number; electrique: boolean; proprietaire: string };
type Trajet = { id: string; vehicule_id: string; date_trajet: string; depart: string; arrivee: string; motif: string; km: number; note_depense_id: string | null };

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const finDeMois = (a: number, m: number) => new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);

export default async function PageTrajets(props: PageProps<"/trajets">) {
  const sp = await props.searchParams;
  const { supabase, entreprise, peutEcrire, email } = await contexte();
  const annee = /^\d{4}$/.test(String(sp.annee ?? "")) ? Number(sp.annee) : new Date().getFullYear();
  const [{ data: v }, { data: t }] = await Promise.all([
    supabase.from("vehicules").select("*").eq("entreprise_id", entreprise.id).eq("actif", true).order("created_at"),
    supabase.from("trajets").select("*").eq("entreprise_id", entreprise.id).gte("date_trajet", `${annee}-01-01`).lte("date_trajet", `${annee}-12-31`).order("date_trajet", { ascending: false }),
  ]);
  const vehicules = (v ?? []) as Vehicule[];
  const trajets = (t ?? []) as Trajet[];
  const frequents = [...new Map(trajets.map((x) => [x.motif, x])).values()].slice(0, 30);

  // Synthèse par véhicule et par mois (barème progressif sur l'année)
  const lignes: { vehicule: Vehicule; mois: number; km: number; kmARembourser: number; montant: number; rembourse: boolean }[] = [];
  for (const vh of vehicules) {
    let cumul = 0;
    for (let m = 1; m <= 12; m++) {
      const duMois = trajets.filter((x) => x.vehicule_id === vh.id && Number(x.date_trajet.slice(5, 7)) === m);
      const km = duMois.reduce((s, x) => s + Number(x.km), 0);
      if (km > 0) {
        const kmARembourser = duMois.filter((x) => !x.note_depense_id).reduce((s, x) => s + Number(x.km), 0);
        lignes.push({ vehicule: vh, mois: m, km, kmARembourser, montant: indemnitePeriode(cumul, km, vh.puissance_cv, vh.electrique), rembourse: kmARembourser === 0 });
      }
      cumul += km;
    }
  }
  const totalAnnuel = lignes.reduce((s, l) => s + l.montant, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h1 className="titre">Trajets et indemnités kilométriques {annee}</h1>
          <p className="text-sm text-discret">Véhicule personnel utilisé pour l'entreprise : barème fiscal {ANNEE_BAREME}, progressif sur l'année (+20 % pour un véhicule électrique).</p>
        </div>
        <Link className="btn" href={`/trajets?annee=${annee - 1}`} aria-label={`Trajets ${annee - 1}`}>← {annee - 1}</Link>
        <Link className="btn" href={`/trajets?annee=${annee + 1}`} aria-label={`Trajets ${annee + 1}`}>{annee + 1} →</Link>
      </div>

      {peutEcrire && vehicules.length === 0 && (
        <FormulaireAction action={ajouterVehicule} libelle="Ajouter le véhicule" className="carte">
          <p className="mb-2 text-sm">Commencez par déclarer le véhicule utilisé (puissance fiscale : case P.6 de la carte grise).</p>
          <div className="grid gap-2 sm:grid-cols-4">
            <label className="text-sm"><span className="etiquette">Nom du véhicule</span><input name="nom" placeholder="Ex. : Clio" className="champ" required /></label>
            <label className="text-sm"><span className="etiquette">Puissance fiscale (CV)</span><input name="puissance_cv" type="number" min={1} max={50} className="champ" required /></label>
            <label className="text-sm"><span className="etiquette">Propriétaire (bénéficiaire)</span><input name="proprietaire" defaultValue={email} className="champ" /></label>
            <label className="flex items-center gap-2 pt-5 text-sm"><input type="checkbox" name="electrique" /> 100 % électrique</label>
          </div>
        </FormulaireAction>
      )}

      {peutEcrire && vehicules.length > 0 && (
        <FormulaireAction action={ajouterTrajet} libelle="Enregistrer le trajet" className="carte">
          <datalist id="motifs">{frequents.map((f) => <option key={f.id} value={f.motif}>{`${f.km} km`}</option>)}</datalist>
          <div className="grid gap-2 sm:grid-cols-6">
            <label className="text-sm"><span className="etiquette">Date</span><input name="date_trajet" type="date" defaultValue={aujourdhui()} className="champ" required /></label>
            <label className="text-sm sm:col-span-2"><span className="etiquette">Motif (client, rendez-vous…)</span><input name="motif" list="motifs" className="champ" required /></label>
            <label className="text-sm"><span className="etiquette">Départ</span><input name="depart" className="champ" /></label>
            <label className="text-sm"><span className="etiquette">Arrivée</span><input name="arrivee" className="champ" /></label>
            <label className="text-sm"><span className="etiquette">Distance (km)</span><input name="km" inputMode="decimal" className="champ" required /></label>
            {vehicules.length > 1 ? (
              <label className="text-sm sm:col-span-2"><span className="etiquette">Véhicule</span>
                <select name="vehicule_id" className="champ">{vehicules.map((x) => <option key={x.id} value={x.id}>{x.nom} ({x.puissance_cv} CV)</option>)}</select>
              </label>
            ) : <input type="hidden" name="vehicule_id" value={vehicules[0].id} />}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="aller_retour" defaultChecked /> Aller-retour (×2)</label>
          </div>
        </FormulaireAction>
      )}

      <section className="carte overflow-x-auto">
        <h2 className="mb-2 font-medium">Notes de frais par mois — total {annee} : {eur(totalAnnuel)}</h2>
        <table className="tableau">
          <thead><tr><th>Mois</th><th>Véhicule</th><th className="num">Km</th><th className="num">Indemnité</th><th>État</th></tr></thead>
          <tbody>
            {lignes.map((l) => {
              const debut = `${annee}-${String(l.mois).padStart(2, "0")}-01`;
              const fin = finDeMois(annee, l.mois);
              return (
                <tr key={`${l.vehicule.id}-${l.mois}`}>
                  <td>{MOIS[l.mois - 1]}</td>
                  <td>{l.vehicule.nom}</td>
                  <td className="num">{l.km.toLocaleString("fr-FR")}</td>
                  <td className="num">{eur(l.montant)}</td>
                  <td>
                    {l.rembourse ? <Link href={`/depenses?annee=${annee}`} className="pastille border-succes text-succes">Note créée</Link>
                      : peutEcrire && fin < aujourdhui() ? (
                        <FormulaireAction action={genererNote.bind(null, l.vehicule.id, debut, fin)} libelle="Générer la note de frais" variante="normal" descriptionBouton={`Générer la note de frais de ${MOIS[l.mois - 1]} (${l.vehicule.nom})`}>{null}</FormulaireAction>
                      ) : <span className="text-xs text-discret">{fin < aujourdhui() ? "à rembourser" : "mois en cours"}</span>}
                  </td>
                </tr>
              );
            })}
            {lignes.length === 0 && (
              <tr>
                <td colSpan={5} className="text-discret">
                  Aucun trajet en {annee}.{" "}
                  {peutEcrire && (vehicules.length === 0
                    ? "Déclarez d'abord votre véhicule ci-dessus, puis notez chaque déplacement professionnel."
                    : "Notez vos déplacements professionnels avec le formulaire ci-dessus : l'indemnité du mois se calcule toute seule.")}
                  {" "}<Link href="/aide#trajets" className="text-accent hover:underline">Lire le guide</Link>
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-discret">La note crée une dépense « à payer » au bénéficiaire (compte 625100, sans TVA). Remboursez-la par virement, puis rapprochez-le dans Banque.</p>
      </section>

      {trajets.length > 0 && (
        <section className="carte overflow-x-auto">
          <h2 className="mb-2 font-medium">Journal des trajets (justificatif en cas de contrôle)</h2>
          <table className="tableau">
            <thead><tr><th>Date</th><th>Motif</th><th>Trajet</th><th className="num">Km</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {trajets.map((x) => (
                <tr key={x.id}>
                  <td>{dateFr(x.date_trajet)}</td>
                  <td>{x.motif}</td>
                  <td className="text-xs text-discret">{[x.depart, x.arrivee].filter(Boolean).join(" → ")}</td>
                  <td className="num">{Number(x.km).toLocaleString("fr-FR")}</td>
                  <td className="text-right">
                    {peutEcrire && !x.note_depense_id && (
                      <FormulaireAction action={supprimerTrajet.bind(null, x.id)} libelle="×" variante="normal" confirmation={`Supprimer le trajet du ${dateFr(x.date_trajet)} (${x.motif}) ?`} descriptionBouton={`Supprimer le trajet du ${dateFr(x.date_trajet)}`}>{null}</FormulaireAction>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
