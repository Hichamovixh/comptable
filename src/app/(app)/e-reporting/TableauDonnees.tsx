import { LIBELLES_CATEGORIE, type DonneesEReporting } from "@/lib/ereporting/calcul";
import { dateFr, eur } from "@/lib/format";

const NATURES: Record<string, string> = { services: "Services", biens: "Biens", mixte: "Biens et services" };

/** Détail des données d'une déclaration d'e-reporting (format interne « compta-ereporting/1 »). */
export function TableauDonnees({ donnees }: { donnees: DonneesEReporting }) {
  if (donnees.flux === "paiements") {
    return (
      <div className="overflow-x-auto">
        <table className="tableau">
          <caption className="text-left text-sm font-medium">Encaissements de prestations de services (particuliers)</caption>
          <thead><tr><th>Date</th><th className="num">Taux</th><th className="num">Base HT</th><th className="num">TVA</th><th className="num">Encaissé TTC</th><th className="num">Paiements</th></tr></thead>
          <tbody>
            {donnees.encaissements_b2c.map((a) => (
              <tr key={`${a.date}-${a.taux}`}>
                <td>{dateFr(a.date)}</td><td className="num">{a.taux} %</td><td className="num">{eur(a.base_ht)}</td><td className="num">{eur(a.tva)}</td>
                <td className="num">{eur(a.montant_encaisse)}</td><td className="num">{a.nb_paiements}</td>
              </tr>
            ))}
            {donnees.encaissements_b2c.length === 0 && <tr><td colSpan={6} className="text-discret">Aucun encaissement concerné sur la période.</td></tr>}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <div className="overflow-x-auto">
        <table className="tableau">
          <caption className="text-left text-sm font-medium">Ventes aux particuliers (totaux par jour)</caption>
          <thead><tr><th>Date</th><th>Nature</th><th>Catégorie</th><th className="num">Taux</th><th className="num">Base HT</th><th className="num">TVA</th><th className="num">Documents</th></tr></thead>
          <tbody>
            {donnees.ventes_b2c.map((a) => (
              <tr key={`${a.date}-${a.nature}-${a.categorie_tva}-${a.taux}`}>
                <td>{dateFr(a.date)}</td><td>{NATURES[a.nature] ?? a.nature}</td><td>{a.categorie_tva}</td><td className="num">{a.taux} %</td>
                <td className="num">{eur(a.base_ht)}</td><td className="num">{eur(a.tva)}</td><td className="num">{a.nb_documents}</td>
              </tr>
            ))}
            {donnees.ventes_b2c.length === 0 && <tr><td colSpan={7} className="text-discret">Aucune vente à un particulier.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="overflow-x-auto">
        <table className="tableau">
          <caption className="text-left text-sm font-medium">Ventes à des clients étrangers (détail par facture)</caption>
          <thead><tr><th>Date</th><th>N°</th><th>Client</th><th>Pays</th><th>Opération</th><th className="num">HT</th><th className="num">TVA</th></tr></thead>
          <tbody>
            {donnees.ventes_international.map((v) => (
              <tr key={`${v.numero}-${v.date}`}>
                <td>{dateFr(v.date)}</td><td>{v.numero}{v.type_document === "381" ? " (avoir)" : ""}</td><td>{v.client.nom}</td><td>{v.client.pays}</td>
                <td>{LIBELLES_CATEGORIE[v.categorie]}</td><td className="num">{eur(v.total_ht)}</td><td className="num">{eur(v.total_tva)}</td>
              </tr>
            ))}
            {donnees.ventes_international.length === 0 && <tr><td colSpan={7} className="text-discret">Aucune vente à un client étranger.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="overflow-x-auto">
        <table className="tableau">
          <caption className="text-left text-sm font-medium">Achats auprès de fournisseurs étrangers</caption>
          <thead><tr><th>Date</th><th>Pièce</th><th>Fournisseur</th><th>Pays</th><th className="num">HT</th><th className="num">TVA</th></tr></thead>
          <tbody>
            {donnees.achats_international.map((a) => (
              <tr key={`${a.reference}-${a.date}`}>
                <td>{dateFr(a.date)}</td><td>{a.reference}</td><td>{a.fournisseur.nom}</td><td>{a.fournisseur.pays}</td>
                <td className="num">{eur(a.total_ht)}</td><td className="num">{eur(a.total_tva)}</td>
              </tr>
            ))}
            {donnees.achats_international.length === 0 && <tr><td colSpan={6} className="text-discret">Aucun achat à l'étranger qualifié sur la période.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
