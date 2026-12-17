import type { Metadata } from "next";
import Link from "next/link";
import { AvertissementCases } from "@/components/TableauDeclaration";
import { contexte } from "@/lib/auth";
import { chargerLiasse, exerciceDecale } from "@/lib/declarations/chargement";
import { SEUIL_ACOMPTES } from "@/lib/declarations/is";
import { aujourdhui, dateFr, eur } from "@/lib/format";

export const metadata: Metadata = { title: "Acomptes et solde d'IS" };

export default async function PageIS(props: PageProps<"/declarations/is">) {
  const sp = await props.searchParams;
  const { supabase, entreprise } = await contexte();
  const jour = aujourdhui();
  if (entreprise.regime_fiscal !== "is") {
    return (
      <div className="space-y-4">
        <h1 className="titre">Acomptes et solde d&apos;IS</h1>
        <p className="carte text-sm">Entreprise à l&apos;impôt sur le revenu : pas d&apos;impôt sur les sociétés.</p>
      </div>
    );
  }
  const n = Math.max(-20, Math.min(1, Number.isInteger(Number(sp.n)) && sp.n !== undefined ? Number(sp.n) : 0));
  const ex = exerciceDecale(entreprise, n, jour);
  const c = await chargerLiasse(supabase, entreprise, ex);
  const l = c.liasse;
  const totalAcomptes = c.acomptes.reduce((t, a) => t + a.montant, 0);
  const requete = `type=is&n=${n}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h1 className="titre">Acomptes et solde d&apos;impôt sur les sociétés</h1>
          <p className="text-sm text-discret">Exercice du {dateFr(ex.debut)} au {dateFr(ex.fin)}</p>
        </div>
        <Link className="btn" href={`?n=${n - 1}`}>← Exercice précédent</Link>
        {n < 1 && <Link className="btn" href={`?n=${n + 1}`}>Exercice suivant →</Link>}
        <Link className="btn" href={`/imprimer/declarations?${requete}`}>Imprimer</Link>
        <a className="btn" href={`/api/declarations?${requete}`}>Export CSV</a>
      </div>
      <AvertissementCases />

      <section className="carte space-y-2">
        <h2 className="font-medium">Acomptes (relevé 2571)</h2>
        <p className="text-sm text-discret">
          IS de référence (exercice précédent, calculé depuis vos écritures et vos saisies fiscales) : {c.isReference === null ? "aucun (premier exercice)" : eur(c.isReference)}.
          Acomptes dus si cet IS dépasse {eur(SEUIL_ACOMPTES)} : 25 % chacun aux 15 mars, 15 juin, 15 septembre et 15 décembre compris dans l&apos;exercice.
        </p>
        {c.dispense ? (
          <p className="text-sm">{c.dispense}</p>
        ) : (
          <table className="tableau max-w-3xl">
            <thead><tr><th>N°</th><th>Échéance</th><th>Base</th><th className="num">Montant</th></tr></thead>
            <tbody>
              {c.acomptes.map((a) => (
                <tr key={a.numero} className={a.date < jour ? "text-discret" : undefined}>
                  <td>{a.numero}</td><td>{dateFr(a.date)}</td><td className="text-xs">{a.base}</td><td className="num">{eur(a.montant)}</td>
                </tr>
              ))}
              <tr className="font-semibold"><td colSpan={3}>Total</td><td className="num">{eur(totalAcomptes)}</td></tr>
            </tbody>
          </table>
        )}
        <p className="text-xs text-discret">
          Paiements d&apos;IS rapprochés en banque sur l&apos;exercice (compte 444, y compris le solde de l&apos;exercice précédent) : {eur(c.paiementsIS)}.
          Vous pouvez moduler (réduire) un acompte sous votre responsabilité si l&apos;IS de l&apos;exercice sera plus faible.
        </p>
      </section>

      <section className="carte space-y-2">
        <h2 className="font-medium">Solde (relevé 2572)</h2>
        <ul className="space-y-1 text-sm">
          <li>IS dû sur l&apos;exercice : {eur(l.is.total)} (15 % sur {eur(l.is.baseTauxReduit)}, 25 % sur {eur(l.is.baseTauxNormal)})</li>
          <li>Crédits d&apos;impôt imputés : − {eur(l.solde.creditsImpot)}</li>
          <li>Acomptes {c.parametres.acomptesVerses === null ? "calculés" : "versés (saisis)"} : − {eur(l.solde.acomptes)}</li>
          <li className="font-semibold">{l.solde.excedent > 0 ? `Excédent à restituer : ${eur(l.solde.excedent)}` : `Solde à payer : ${eur(l.solde.solde)}`} au plus tard le {dateFr(l.solde.date)}</li>
        </ul>
        <p className="text-xs text-discret">Montants à saisir dans <Link href={`/declarations/liasse?n=${Math.min(0, n)}`} className="text-accent hover:underline">la liasse</Link> (réintégrations, déficits, crédits d&apos;impôt, acomptes réellement versés).</p>
      </section>

      <section className="carte">
        <h2 className="mb-2 font-medium">Calendrier de l&apos;exercice</h2>
        <table className="tableau max-w-3xl">
          <thead><tr><th>Date limite</th><th>Échéance</th><th>Formulaire</th><th className="num">Montant</th></tr></thead>
          <tbody>
            {c.calendrier.map((e) => (
              <tr key={e.date + e.libelle} className={e.date < jour ? "text-discret" : undefined}>
                <td>{dateFr(e.date)}</td><td>{e.libelle}</td><td>{e.formulaire}</td><td className="num">{e.montant === null ? "" : eur(e.montant)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-discret">Dates indicatives (télérèglement obligatoire) : vérifiez-les dans votre espace professionnel impots.gouv.fr.</p>
      </section>
    </div>
  );
}
