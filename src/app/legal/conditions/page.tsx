import Link from "next/link";
import { MARQUE } from "@/lib/marque";
import { metadonneesPage } from "@/lib/vitrine";

export const metadata = metadonneesPage({
  titre: "Conditions générales",
  description: `Documents contractuels du service ${MARQUE.nom} : conditions d'utilisation, conditions de vente et accord de sous-traitance RGPD.`,
  chemin: "/legal/conditions",
});

/** Page d'entrée des documents contractuels (lien de la case à cocher de l'inscription). */
export default function Conditions() {
  return (
    <>
      <h1>Conditions générales</h1>
      <p>En créant un compte, vous acceptez les documents suivants, qui forment ensemble le contrat entre votre entreprise et l'éditeur de {MARQUE.nom} :</p>
      <ul>
        <li>
          <Link href="/legal/cgu">Conditions générales d'utilisation</Link> : description du Service, compte, accès des membres et de
          l'expert-comptable, responsabilités.
        </li>
        <li>
          <Link href="/legal/cgv">Conditions générales de vente</Link> : essai gratuit, abonnement, paiement, résiliation, réversibilité et
          export FEC.
        </li>
        <li>
          <Link href="/legal/sous-traitance">Accord de sous-traitance (article 28 du RGPD)</Link> : engagements de l'éditeur pour les données
          que vous enregistrez au sujet de vos clients et fournisseurs.
        </li>
      </ul>
      <p>
        Les traitements réalisés par l'éditeur pour son propre compte sont décrits dans la{" "}
        <Link href="/legal/confidentialite">politique de confidentialité</Link>.
      </p>
    </>
  );
}
