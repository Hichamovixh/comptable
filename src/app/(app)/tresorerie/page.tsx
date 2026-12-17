import Link from "next/link";
import { GraphiqueTresorerie } from "@/components/Graphiques";
import { contexte } from "@/lib/auth";
import { dateFr, eur } from "@/lib/format";
import { ibanCourt, nomCompte } from "@/lib/banque/comptes";
import { chargerPrevision } from "@/lib/pilotage";

const CATEGORIE: Record<string, string> = {
  client: "Facture client",
  recurrent: "Facture récurrente",
  fournisseur: "Fournisseur",
  fiscal: "Impôts et taxes",
  charges: "Dépenses courantes",
};

export default async function PageTresorerie(props: PageProps<"/tresorerie">) {
  const sp = await props.searchParams;
  const compteDemande = typeof sp.compte === "string" && /^[0-9a-f-]{36}$/.test(sp.compte) ? sp.compte : null;
  const { supabase, entreprise } = await contexte();
  const p = await chargerPrevision(supabase, entreprise, 90, compteDemande);
  const plusieurs = p.soldesBancaires.length > 1;
  const alerte = p.minimum.solde < 0;
  const detail = p.mouvements.filter((m) => m.categorie !== "charges");

  return (
    <div className="space-y-4">
      <div>
        <h1 className="titre">Trésorerie prévisionnelle</h1>
        <p className="text-sm text-discret">90 prochains jours, à partir de votre solde bancaire, de vos factures, récurrences, dépenses et échéances fiscales.</p>
      </div>

      {plusieurs && (
        <nav aria-label="Compte bancaire affiché" className="flex flex-wrap gap-2">
          <Link href="/tresorerie" className={p.compte ? "btn" : "btn border-accent"} aria-current={p.compte ? undefined : "page"}>Tous les comptes</Link>
          {p.soldesBancaires.map(({ compte }) => (
            <Link key={compte.id} href={`/tresorerie?compte=${compte.id}`} className={p.compte?.id === compte.id ? "btn border-accent" : "btn"} aria-current={p.compte?.id === compte.id ? "page" : undefined}>
              {nomCompte(compte)}
            </Link>
          ))}
        </nav>
      )}

      {plusieurs && !p.compte && (
        <section className="carte overflow-x-auto">
          <h2 className="mb-2 font-medium">Solde par compte bancaire</h2>
          <table className="tableau">
            <thead><tr><th>Compte</th><th>IBAN</th><th className="num">Solde comptable</th></tr></thead>
            <tbody>
              {p.soldesBancaires.map(({ compte, solde }) => (
                <tr key={compte.id}>
                  <td>{nomCompte(compte)}{compte.par_defaut && <span className="ml-1 pastille">par défaut</span>}{compte.archive && <span className="ml-1 pastille">archivé</span>}</td>
                  <td className="text-xs text-discret">{compte.iban ? ibanCourt(compte.iban) : "—"}</td>
                  <td className={`num ${solde < 0 ? "text-danger" : ""}`}>{eur(solde)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-discret">Le solde consolidé ci-dessous inclut aussi la caisse (comptes 53).</p>
        </section>
      )}

      {p.compte && (
        <p className="text-sm text-discret">
          {p.compte.par_defaut
            ? "Compte par défaut : il reçoit les factures qui lui sont affectées ou sans compte choisi, et supporte les dépenses, récurrences et échéances fiscales prévues."
            : "Compte secondaire : seules les factures dont il est le compte de règlement sont prévues ; les autres flux sont imputés au compte par défaut."}
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-4">
        <div className="carte"><p className="etiquette">{p.compte ? "Solde du compte aujourd'hui" : "Solde aujourd'hui"}</p><p className="text-xl font-semibold tabular-nums">{eur(p.soldeInitial)}</p></div>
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
