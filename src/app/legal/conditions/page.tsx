import type { Metadata } from "next";
import Link from "next/link";
import { MARQUE, OFFRES } from "@/lib/marque";

export const metadata: Metadata = { title: "Conditions générales d'utilisation et de vente" };

export default function Conditions() {
  const e = MARQUE.editeur;
  return (
    <>
      <h1>Conditions générales d'utilisation et de vente</h1>
      <p>Version du [DATE]. Les présentes conditions régissent l'utilisation du service {MARQUE.nom} édité par {e.raisonSociale} (« l'Éditeur ») par tout professionnel (« le Client »).</p>

      <h2>1. Objet</h2>
      <p>
        {MARQUE.nom} est un logiciel en ligne permettant d'établir devis et factures (dont factures au format Factur-X), de suivre
        encaissements, dépenses et opérations bancaires, de préparer les montants de TVA et de produire des états comptables et
        le fichier des écritures comptables (FEC).
      </p>

      <h2>2. Accès au service et compte</h2>
      <ul>
        <li>Le service est réservé aux professionnels (entreprises, indépendants), agissant pour les besoins de leur activité.</li>
        <li>Le Client est responsable de la confidentialité de ses identifiants et des accès qu'il accorde (membres, expert-comptable).</li>
        <li>Les informations de l'entreprise (SIREN, adresse, TVA…) sont renseignées sous la responsabilité du Client.</li>
      </ul>

      <h2>3. Essai gratuit et abonnement</h2>
      <ul>
        <li>Chaque entreprise bénéficie d'un essai gratuit de 30 jours, sans moyen de paiement.</li>
        <li>
          Offres : {OFFRES.map((o) => `${o.nom} à ${o.prixMensuelHT} € HT par mois`).join(", ")}, par entreprise. Prix en euros hors taxes,
          TVA en sus au taux en vigueur.
        </li>
        <li>L'abonnement est mensuel, payable d'avance par carte ou prélèvement via le prestataire de paiement Stripe, et reconduit tacitement.</li>
        <li>Résiliation à tout moment depuis l'espace Abonnement, effective à la fin de la période payée. Aucun remboursement au prorata.</li>
        <li>L'Éditeur peut modifier ses prix avec un préavis d'au moins 30 jours par email ; le Client peut alors résilier.</li>
      </ul>

      <h2>4. Fin d'essai, impayé, résiliation</h2>
      <p>
        À la fin de l'essai sans abonnement, après résiliation, ou 14 jours après un échec de paiement, l'espace passe en lecture seule :
        les données, documents et exports (PDF, Factur-X, FEC) restent consultables et téléchargeables, la création et la modification sont
        suspendues. Sur demande ou 12 mois après la fin de l'abonnement, les données peuvent être supprimées, sous réserve des durées de
        conservation légales rappelées dans la politique de confidentialité.
      </p>

      <h2>5. Obligations et responsabilité du Client</h2>
      <ul>
        <li>
          Le service est un outil d'aide : le Client reste seul responsable de l'exactitude des données saisies, de ses obligations de
          facturation, de ses déclarations fiscales et sociales, de la tenue et de l'arrêté de ses comptes.
        </li>
        <li>
          Les estimations (impôt sur les sociétés, TVA, échéances, états financiers simplifiés) sont fournies à titre indicatif et ne
          constituent pas un conseil fiscal, juridique ou comptable. L'Éditeur n'exerce pas l'activité d'expertise comptable.
        </li>
        <li>Le Client s'interdit tout usage frauduleux, toute tentative d'accès aux données d'autrui et toute surcharge volontaire du service.</li>
      </ul>

      <h2>6. Obligations de l'Éditeur</h2>
      <ul>
        <li>Fournir le service avec diligence (obligation de moyens) et le maintenir à jour des évolutions réglementaires raisonnablement prévisibles.</li>
        <li>Assurer la sécurité des données : hébergement dans l'Union européenne, cloisonnement par entreprise, chiffrement des échanges, sauvegardes.</li>
        <li>Des interruptions pour maintenance peuvent intervenir ; elles sont, dans la mesure du possible, annoncées et planifiées hors heures ouvrées.</li>
      </ul>

      <h2>7. Limitation de responsabilité</h2>
      <p>
        La responsabilité de l'Éditeur, toutes causes confondues, est limitée aux sommes payées par le Client au titre des 12 derniers mois.
        L'Éditeur ne répond pas des dommages indirects (perte de chiffre d'affaires, pénalités, majorations fiscales résultant de données
        inexactes ou de déclarations non vérifiées par le Client).
      </p>

      <h2>8. Données personnelles</h2>
      <p>
        Pour les données de ses propres clients et fournisseurs saisies dans le service, le Client est responsable de traitement et l'Éditeur
        sous-traitant au sens de l'article 28 du RGPD ; les engagements correspondants figurent dans la{" "}
        <Link href="/legal/confidentialite" className="text-accent">politique de confidentialité</Link>, qui vaut accord de sous-traitance.
      </p>

      <h2>9. Réversibilité</h2>
      <p>Le Client peut à tout moment exporter ses factures (PDF/Factur-X), ses données comptables (FEC) et, sur demande, l'ensemble de ses données dans un format structuré.</p>

      <h2>10. Droit applicable</h2>
      <p>Les présentes conditions sont soumises au droit français. À défaut d'accord amiable, tout litige relève des tribunaux compétents du ressort du siège de l'Éditeur.</p>
    </>
  );
}
