import Link from "next/link";
import { Valeur } from "@/components/vitrine/Valeur";
import { DELAI_GRACE_JOURS } from "@/lib/abonnement";
import { ESSAI_JOURS, MARQUE, OFFRES } from "@/lib/marque";
import { metadonneesPage, prix, prixTTC } from "@/lib/vitrine";

export const metadata = metadonneesPage({
  titre: "Conditions générales de vente",
  description: `Essai gratuit, abonnement, prix, paiement, résiliation et réversibilité des données (export FEC) du service ${MARQUE.nom}.`,
  chemin: "/legal/cgv",
});

export default function Cgv() {
  const e = MARQUE.editeur;
  return (
    <>
      <h1>Conditions générales de vente</h1>
      <p>
        Les présentes conditions générales de vente (« CGV ») s'appliquent aux abonnements au service {MARQUE.nom} (« le Service ») souscrits
        auprès de <Valeur v={e.raisonSociale} /> (« l'Éditeur ») par un professionnel (« le Client »). Elles complètent les{" "}
        <Link href="/legal/cgu">conditions générales d'utilisation</Link> et prévalent sur tout document du Client. Le Service étant réservé aux
        professionnels, les dispositions du Code de la consommation relatives au droit de rétractation ne s'appliquent pas.
      </p>

      <h2>1. Essai gratuit</h2>
      <ul>
        <li>Chaque entreprise créée dans le Service bénéficie d'un essai gratuit de {ESSAI_JOURS} jours, avec toutes les fonctions, sans moyen de paiement.</li>
        <li>L'essai ne se transforme pas automatiquement en abonnement payant. À son terme, sans souscription, l'espace passe en lecture seule (article 5).</li>
      </ul>

      <h2>2. Offres et prix</h2>
      <div className="overflow-x-auto">
        <table>
          <thead>
            <tr>
              <th scope="col">Offre</th>
              <th scope="col">Pour qui</th>
              <th scope="col">Prix HT par mois et par entreprise</th>
              <th scope="col">Prix TTC (TVA 20 %)</th>
            </tr>
          </thead>
          <tbody>
            {OFFRES.map((o) => (
              <tr key={o.code}>
                <td>{o.nom}</td>
                <td>{o.pour}</td>
                <td>{prix(o.prixMensuelHT)}</td>
                <td>{prix(prixTTC(o.prixMensuelHT))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul>
        <li>Le contenu de chaque offre est décrit sur la page <Link href="/tarifs">Tarifs</Link> à la date de souscription.</li>
        <li>L'accès en lecture seule accordé à un expert-comptable est inclus dans toutes les offres, sans supplément.</li>
        <li>Les prix sont exprimés en euros hors taxes ; la TVA est due en sus au taux en vigueur. Un abonnement est dû pour chaque entreprise.</li>
        <li>Des codes promotionnels peuvent être proposés ; ils s'appliquent selon les conditions indiquées lors de leur diffusion.</li>
      </ul>

      <h2>3. Souscription et paiement</h2>
      <ul>
        <li>La souscription est faite par un administrateur de l'entreprise depuis l'écran Abonnement, sur la page de paiement sécurisée du prestataire Stripe. Le contrat est formé à la confirmation du paiement.</li>
        <li>L'abonnement est mensuel, payable d'avance, et reconduit tacitement chaque mois à la date anniversaire de la souscription.</li>
        <li>Le moyen de paiement est enregistré et débité par Stripe ; l'Éditeur n'a jamais accès aux numéros de carte. Une facture est émise à chaque échéance et reste téléchargeable depuis le portail d'abonnement.</li>
        <li>Le changement d'offre se fait depuis le portail d'abonnement ; l'ajustement du prix est calculé par Stripe au prorata de la période en cours, sauf indication contraire au moment du changement.</li>
      </ul>

      <h2>4. Retard ou défaut de paiement</h2>
      <p>
        En cas d'échec d'un prélèvement, le Client est invité à mettre à jour son moyen de paiement. Le Service reste pleinement utilisable
        pendant {DELAI_GRACE_JOURS} jours à compter de l'échec ; au-delà, l'espace passe en lecture seule jusqu'à régularisation. Conformément
        à l'article L441-10 du Code de commerce, toute somme non payée à l'échéance porte intérêt au taux de trois fois le taux d'intérêt légal
        et donne lieu à une indemnité forfaitaire pour frais de recouvrement de 40 €.
      </p>

      <h2>5. Lecture seule</h2>
      <p>
        À la fin de l'essai sans abonnement, après une résiliation devenue effective, ou à l'issue du délai prévu à l'article 4, l'espace de
        l'entreprise passe en lecture seule : les données, documents et exports (PDF, Factur-X, FEC) restent consultables et téléchargeables,
        mais la création et la modification sont suspendues. Une nouvelle souscription rétablit immédiatement toutes les fonctions.
      </p>

      <h2>6. Durée et résiliation</h2>
      <ul>
        <li>L'abonnement est sans engagement de durée. Le Client peut le résilier à tout moment depuis le portail d'abonnement (écran Abonnement, « Gérer mon abonnement »).</li>
        <li>La résiliation prend effet à la fin de la période mensuelle en cours, déjà payée ; aucun remboursement au prorata n'est dû.</li>
        <li>L'Éditeur peut résilier un abonnement en cas de manquement grave du Client aux CGU, dans les conditions prévues par celles-ci, ou en cas d'arrêt du Service annoncé au moins 3 mois à l'avance par email ; dans ce dernier cas, la part des sommes payées d'avance correspondant à la période non servie est remboursée.</li>
      </ul>

      <h2>7. Réversibilité et conservation des données</h2>
      <ul>
        <li>
          À tout moment, y compris en lecture seule, le Client peut exporter : ses factures et avoirs (PDF Factur-X et XML), ses justificatifs,
          et le fichier des écritures comptables (FEC, au format prévu par l'article A47 A-1 du Livre des procédures fiscales), qui permet de
          reprendre sa comptabilité dans tout logiciel comptable.
        </li>
        <li>Sur simple demande à <a href={`mailto:${MARQUE.emailSupport}`}>{MARQUE.emailSupport}</a>, l'Éditeur fournit en outre l'ensemble des Données du Client dans un format structuré et couramment utilisé, sans frais, dans un délai de 30 jours.</li>
        <li>
          Après la fin de l'abonnement, l'espace reste accessible en lecture seule pendant{" "}
          <mark className="a-completer">[À COMPLÉTER : durée de conservation après la fin de l'abonnement, par exemple 12 mois]</mark>. À l'issue de
          ce délai, ou plus tôt sur demande du Client, les données sont supprimées, après un rappel par email invitant le Client à les exporter.
        </li>
        <li>
          Le Service n'est pas un service d'archivage légal : le Client conserve lui-même ses factures et pièces comptables pendant les durées
          légales (dix ans pour les documents comptables, article L123-22 du Code de commerce ; six ans pour le droit de contrôle fiscal,
          article L102 B du Livre des procédures fiscales).
        </li>
      </ul>

      <h2>8. Évolution des prix</h2>
      <p>
        L'Éditeur peut modifier ses prix. Tout changement est notifié par email au moins 30 jours avant son application à l'abonnement en cours ;
        le Client qui le refuse peut résilier avant cette date, sans frais.
      </p>

      <h2>9. Responsabilité</h2>
      <p>
        La responsabilité de l'Éditeur, toutes causes confondues, est limitée au montant des sommes payées par le Client au titre du Service au
        cours des 12 mois précédant le fait générateur. L'Éditeur ne répond pas des dommages indirects, notamment perte de chiffre d'affaires,
        pénalités, majorations ou redressements résultant de données inexactes ou de déclarations non vérifiées par le Client. Ces limitations ne
        s'appliquent pas en cas de faute lourde ou dolosive.
      </p>

      <h2>10. Force majeure</h2>
      <p>
        Aucune partie n'est responsable d'un manquement causé par un événement de force majeure au sens de l'article 1218 du Code civil. Si
        l'événement dure plus de 30 jours, chaque partie peut résilier l'abonnement par email.
      </p>

      <h2>11. Droit applicable et litiges</h2>
      <p>
        Les CGV sont soumises au droit français. À défaut d'accord amiable dans un délai de 30 jours, tout litige est porté devant le tribunal
        de commerce de <Valeur v={e.villeTribunal} />.
      </p>
    </>
  );
}
