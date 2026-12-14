import { GraphiqueTresorerie } from "@/components/Graphiques";
import { contexte } from "@/lib/auth";
import { dateFr, eur } from "@/lib/format";
import { chargerPrevision } from "@/lib/pilotage";

const CATEGORIE: Record<string, string> = {
  client: "Facture client",
  recurrent: "Facture récurrente",
  fournisseur: "Fournisseur",
  fiscal: "Impôts et taxes",
  charges: "Dépenses courantes",
};

export default async function PageTresorerie() {
  const { supabase, entreprise } = await contexte();
  const p = await chargerPrevision(supabase, entreprise, 90);
  const alerte = p.minimum.solde < 0;
  const detail = p.mouvements.filter((m) => m.categorie !== "charges");

  return (
    <div className="space-y-4">
      <div>
        <h1 className="titre">Trésorerie prévisionnelle</h1>
        <p className="text-sm text-discret">90 prochains jours, à partir de votre solde bancaire, de vos factures, récurrences, dépenses et échéances fiscales.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <div className="carte"><p className="etiquette">Solde aujourd'hui</p><p className="text-xl font-semibold tabular-nums">{eur(p.soldeInitial)}</p></div>
        <div className="carte"><p className="etiquette">Entrées prévues</p><p className="text-xl font-semibold tabular-nums text-succes">+{eur(p.entrees)}</p></div>
        <div className="carte"><p className="etiquette">Sorties prévues</p><p className="text-xl font-semibold tabular-nums">−{eur(p.sorties)}</p></div>
        <div className={`carte ${alerte ? "border-danger" : ""}`}>
          <p className="etiquette">Solde dans 90 jours</p>
          <p className={`text-xl font-semibold tabular-nums ${p.soldeFinal < 0 ? "text-danger" : ""}`}>{eur(p.soldeFinal)}</p>
          <p className={`text-xs ${alerte ? "text-danger" : "text-discret"}`}>Point bas : {eur(p.minimum.solde)} le {dateFr(p.minimum.date)}</p>
        </div>
      </div>

      {alerte && (
        <p className="carte border-danger text-sm text-danger">
          Attention : votre trésorerie passerait sous zéro autour du {dateFr(p.minimum.date)}. Relancez les factures en retard, décalez une dépense ou anticipez un financement.
        </p>
      )}

      <section className="carte">
        <h2 className="mb-2 font-medium">Solde projeté semaine par semaine</h2>
        <GraphiqueTresorerie points={p.points} />
      </section>

      <section className="carte overflow-x-auto">
        <h2 className="mb-2 font-medium">Mouvements prévus</h2>
        <table className="tableau">
          <thead><tr><th>Date</th><th>Libellé</th><th>Type</th><th className="num">Montant</th></tr></thead>
          <tbody>
            {detail.map((m, i) => (
              <tr key={`${m.date}-${i}`}>
                <td>{dateFr(m.date)}</td>
                <td>{m.libelle}{m.enRetard && <span className="ml-1 pastille border-danger text-danger">en retard</span>}</td>
                <td className="text-xs text-discret">{CATEGORIE[m.categorie]}</td>
                <td className={`num ${m.montant > 0 ? "text-succes" : ""}`}>{m.montant > 0 ? "+" : "−"}{eur(Math.abs(m.montant))}</td>
              </tr>
            ))}
            {p.chargesMensuelles > 0 && (
              <tr><td>Chaque semaine</td><td>Dépenses courantes (moyenne des 3 derniers mois)</td><td className="text-xs text-discret">{CATEGORIE.charges}</td><td className="num">−{eur(p.chargesMensuelles)} / mois</td></tr>
            )}
            {detail.length === 0 && p.chargesMensuelles === 0 && (
              <tr>
                <td colSpan={4} className="text-discret">
                  Aucun mouvement prévu. La prévision se remplit avec vos factures à encaisser, vos factures récurrentes et vos dépenses non payées.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <p className="text-xs text-discret">
        Estimation : factures encaissées à leur échéance (une semaine après aujourd'hui si déjà en retard), dépenses non payées réglées 30 jours après leur date,
        TVA et acomptes d'IS estimés d'après vos chiffres. Les montants réels peuvent différer.
      </p>
    </div>
  );
}
