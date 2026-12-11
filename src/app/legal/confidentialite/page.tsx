import type { Metadata } from "next";
import { MARQUE } from "@/lib/marque";

export const metadata: Metadata = { title: "Politique de confidentialité" };

export default function Confidentialite() {
  const e = MARQUE.editeur;
  return (
    <>
      <h1>Politique de confidentialité</h1>
      <p>Version du [DATE].</p>

      <h2>1. Deux rôles distincts</h2>
      <ul>
        <li>
          <strong>Données des utilisateurs du service</strong> (compte, facturation de l'abonnement, support) : {e.raisonSociale} est
          responsable de traitement.
        </li>
        <li>
          <strong>Données saisies par le Client</strong> (ses clients, fournisseurs, factures, opérations bancaires) : le Client est
          responsable de traitement, {e.raisonSociale} agit comme sous-traitant (article 28 du RGPD), uniquement sur instruction du Client
          et pour fournir le service.
        </li>
      </ul>

      <h2>2. Données traitées en tant que responsable de traitement</h2>
      <ul>
        <li>Compte : email, mot de passe (stocké chiffré par le prestataire d'authentification), journaux de connexion. Base : exécution du contrat.</li>
        <li>Abonnement : identité de l'entreprise, adresse de facturation, historique de paiement (les données de carte sont traitées uniquement par Stripe). Base : contrat et obligations légales.</li>
        <li>Support et emails de service. Base : contrat ; emails d'information produit : intérêt légitime, avec désinscription à tout moment.</li>
      </ul>

      <h2>3. Durées de conservation</h2>
      <ul>
        <li>Compte : durée de l'abonnement, puis 12 mois en lecture seule, puis suppression sur demande ou automatiquement.</li>
        <li>
          Factures et pièces comptables : le Client doit les conserver 10 ans (Code de commerce, art. L123-22) et 6 ans pour le contrôle
          fiscal (LPF, art. L102 B). Avant toute suppression, le Client est invité à exporter ses données.
        </li>
        <li>Journaux techniques : 12 mois maximum.</li>
      </ul>

      <h2>4. Sous-traitants ultérieurs</h2>
      <ul>
        <li>Supabase : base de données, authentification et stockage des fichiers, hébergés dans l'Union européenne.</li>
        <li>Vercel : hébergement de l'application ; société américaine, transferts encadrés par le Data Privacy Framework et des clauses contractuelles types.</li>
        <li>Stripe : paiement des abonnements.</li>
        <li>Anthropic (modèle Claude) : lecture automatique des justificatifs déposés, uniquement si la fonction est activée ; le document est transmis pour en extraire les montants.</li>
        <li>[Prestataire d'envoi d'emails] et [plateforme agréée de facturation électronique] : à compléter lors de leur mise en service.</li>
      </ul>
      <p>Le Client est informé de tout changement de sous-traitant ultérieur et peut s'y opposer en résiliant.</p>

      <h2>5. Engagements de sous-traitant</h2>
      <ul>
        <li>Traitement uniquement pour fournir le service ; aucune revente ni exploitation commerciale des données du Client.</li>
        <li>Confidentialité des personnes habilitées ; cloisonnement technique des données par entreprise ; chiffrement des échanges.</li>
        <li>Notification au Client de toute violation de données dans les meilleurs délais, au plus tard 48 heures après sa découverte.</li>
        <li>Assistance au Client pour répondre aux demandes d'exercice de droits ; restitution ou suppression des données en fin de contrat.</li>
      </ul>

      <h2>6. Sécurité</h2>
      <p>Cloisonnement des données par entreprise appliqué au niveau de la base, factures émises non modifiables, archives Factur-X non remplaçables, accès en lecture seule pour l'expert-comptable, sauvegardes régulières.</p>

      <h2>7. Vos droits</h2>
      <p>
        Accès, rectification, effacement, limitation, opposition et portabilité : écrivez à{" "}
        <a className="text-accent" href={`mailto:${MARQUE.emailSupport}`}>{MARQUE.emailSupport}</a>. Vous pouvez saisir la CNIL (www.cnil.fr).
      </p>

      <h2>8. Cookies</h2>
      <p>Le service n'utilise que des cookies strictement nécessaires (session de connexion, entreprise sélectionnée). Aucun cookie publicitaire ni de mesure d'audience tiers.</p>
    </>
  );
}
