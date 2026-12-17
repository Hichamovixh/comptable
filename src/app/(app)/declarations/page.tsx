import type { Metadata } from "next";
import Link from "next/link";
import { AvertissementCases } from "@/components/TableauDeclaration";
import { contexte } from "@/lib/auth";
import { declarationTvaApplicable } from "@/lib/declarations/tva";

export const metadata: Metadata = { title: "Déclarations" };

export default async function PageDeclarations() {
  const { entreprise } = await contexte();
  const tva = declarationTvaApplicable(entreprise.regime_tva);
  const is = entreprise.regime_fiscal === "is";
  return (
    <div className="space-y-4">
      <div>
        <h1 className="titre">Déclarations fiscales</h1>
        <p className="text-sm text-discret">
          Préparées à partir de votre comptabilité, case par case, avec le détail des comptes et des pièces et des contrôles de cohérence.
          Rien n&apos;est déposé automatiquement : recopiez les montants dans votre espace professionnel impots.gouv.fr.{" "}
          <Link href="/aide#declarations" className="text-accent hover:underline">Mode d&apos;emploi</Link>
        </p>
      </div>
      <AvertissementCases />
      <div className="grid gap-4 md:grid-cols-3">
        <section className="carte space-y-2">
          <h2 className="font-medium">TVA ({tva.formulaire ?? "aucune"})</h2>
          <p className="text-sm text-discret">{tva.message}</p>
          {tva.applicable && <Link href="/declarations/tva" className="btn-primaire inline-block">Préparer la déclaration</Link>}
        </section>
        <section className="carte space-y-2">
          <h2 className="font-medium">Liasse 2033 et 2065</h2>
          <p className="text-sm text-discret">
            {is
              ? "Bilan, compte de résultat, résultat fiscal (réintégrations, déficits), immobilisations, provisions et récapitulatif de l'IS (régime réel simplifié)."
              : "Votre entreprise est à l'impôt sur le revenu : la liasse 2033 accompagne la déclaration 2031 ; le récapitulatif d'IS ne s'applique pas."}
          </p>
          <Link href="/declarations/liasse" className="btn-primaire inline-block">Préparer la liasse</Link>
        </section>
        <section className="carte space-y-2">
          <h2 className="font-medium">Acomptes et solde d&apos;IS</h2>
          <p className="text-sm text-discret">Quatre acomptes (si l&apos;IS de l&apos;exercice précédent dépasse 3 000 €), relevé de solde 2572 et calendrier de l&apos;exercice.</p>
          {is ? <Link href="/declarations/is" className="btn-primaire inline-block">Voir le calendrier</Link> : <p className="text-sm">Sans objet (impôt sur le revenu).</p>}
        </section>
      </div>
    </div>
  );
}
