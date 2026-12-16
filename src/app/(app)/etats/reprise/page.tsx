import type { Metadata } from "next";
import Link from "next/link";
import { FormulaireAction } from "@/components/FormulaireAction";
import { ImportCsv } from "@/components/ImportCsv";
import { contexte } from "@/lib/auth";
import { dateFr, eur } from "@/lib/format";
import { exerciceCourant } from "@/lib/periodes";
import { annulerReprise, importerBalance } from "./actions";

export const metadata: Metadata = { title: "Reprise de l'exercice précédent" };

type Reprise = { date_ecriture: string; compte_debit: string; compte_credit: string; montant: number };

export default async function PageReprise() {
  const { supabase, entreprise, peutEcrire, estAdmin } = await contexte();
  const [{ data: comptes, error: e1 }, { data: reprise, error: e2 }] = await Promise.all([
    supabase.from("plan_comptes").select("numero"),
    supabase
      .from("ecritures_od")
      .select("date_ecriture, compte_debit, compte_credit, montant")
      .eq("entreprise_id", entreprise.id)
      .eq("journal", "AN")
      .like("piece_ref", "REPRISE-%"),
  ]);
  if (e1 || e2) throw new Error((e1 ?? e2)?.message);
  const lignes = (reprise ?? []) as Reprise[];
  const total = lignes.reduce((t, l) => t + Number(l.montant), 0);
  const ex = exerciceCourant(entreprise);

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm"><Link href="/etats" className="text-accent hover:underline">← Bilan & clôture</Link></p>
        <h1 className="titre">Reprise de l'exercice précédent</h1>
        <p className="text-sm text-discret">
          Votre société existait avant d'utiliser l'application ? Importez la balance de clôture N-1 (fournie par votre expert-comptable
          ou exportée de votre ancien logiciel) : trésorerie, créances, dettes et capitaux propres partiront des bons montants.
          Les comptes de charges et de produits sont regroupés dans le résultat de l'exercice précédent.{" "}
          <a href="/modeles/modele-balance.csv" download className="text-accent hover:underline">Télécharger le modèle CSV</a>
        </p>
      </div>

      {lignes.length > 0 && (
        <section className="carte space-y-2 text-sm">
          <h2 className="font-medium">Reprise enregistrée</h2>
          <p>
            Balance reprise au {dateFr(lignes[0].date_ecriture)} : {lignes.length} écriture(s) d'à-nouveaux (journal AN), {eur(total)} au total.
            Consultez-les dans le <Link href="/journal" className="text-accent hover:underline">journal</Link>.
          </p>
          {estAdmin && peutEcrire && (
            <FormulaireAction action={annulerReprise} libelle="Annuler la reprise" variante="danger" confirmation="Supprimer toutes les écritures de reprise de la balance ?">{null}</FormulaireAction>
          )}
        </section>
      )}

      {estAdmin && peutEcrire ? (
        <ImportCsv
          type="balance"
          action={importerBalance}
          comptesConnus={((comptes ?? []) as { numero: string }[]).map((c) => c.numero)}
          dateParDefaut={lignes[0]?.date_ecriture ?? ex.debut}
          repriseExistante={lignes.length > 0}
        />
      ) : (
        <p className="carte text-sm">La reprise de balance est réservée aux administrateurs de l'entreprise.</p>
      )}

      <section className="carte space-y-1 text-xs text-discret">
        <p><strong>Contrôles</strong> : balance équilibrée au centime, comptes de classe 1 à 7, aucune opération enregistrée avant la date des à-nouveaux, période non clôturée.</p>
        <p>Les numéros à 8 chiffres (41100000) ou à 3 chiffres (512) sont ramenés au plan à 6 chiffres ; les comptes auxiliaires (411DUPONT) sont regroupés sur le compte collectif.</p>
        <p>Une nouvelle reprise remplace la précédente si vous cochez « Remplacer la reprise existante ».</p>
      </section>
    </div>
  );
}
