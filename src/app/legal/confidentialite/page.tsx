import Link from "next/link";
import { Valeur } from "@/components/vitrine/Valeur";
import { MARQUE } from "@/lib/marque";
import { metadonneesPage } from "@/lib/vitrine";

export const metadata = metadonneesPage({
  titre: "Politique de confidentialité",
  description: `Données personnelles traitées par ${MARQUE.nom} : finalités, bases légales, durées de conservation, sous-traitants, transferts et droits RGPD.`,
  chemin: "/legal/confidentialite",
});

const TRAITEMENTS: { finalite: string; donnees: string; base: string; duree: string }[] = [
  {
    finalite: "Création et gestion du compte, authentification",
    donnees: "Email, mot de passe (conservé sous forme hachée par le prestataire d'authentification), rôle, entreprises rattachées",
    base: "Exécution du contrat (art. 6.1.b RGPD)",
    duree: "Durée du compte, puis suppression avec les données de l'entreprise (voir les CGV, article 7)",
  },
  {
    finalite: "Fourniture du Service pour l'entreprise du Client (devis, factures, comptabilité…)",
    donnees: "Données saisies par le Client : voir l'accord de sous-traitance",
    base: "Le Client est responsable de ce traitement ; l'Éditeur agit comme sous-traitant",
    duree: "Selon les instructions du Client (voir l'accord de sous-traitance)",
  },
  {
    finalite: "Facturation de l'abonnement et comptabilité de l'Éditeur",
    donnees: "Raison sociale, adresse de facturation, numéro de TVA, email, historique des paiements (les données de carte sont traitées par Stripe uniquement)",
    base: "Exécution du contrat et obligation légale (art. 6.1.b et 6.1.c)",
    duree: "10 ans à compter de la clôture de l'exercice (art. L123-22 du Code de commerce)",
  },
  {
    finalite: "Emails de service (confirmation d'adresse, mot de passe oublié, invitations, informations sur l'abonnement)",
    donnees: "Email, prénom ou nom s'il est renseigné, contenu du message",
    base: "Exécution du contrat (art. 6.1.b)",
    duree: "Durée du compte ; journaux d'envoi conservés 12 mois au plus",
  },
  {
    finalite: "Support et réclamations",
    donnees: "Échanges avec le support, informations utiles à la demande",
    base: "Exécution du contrat et intérêt légitime à répondre aux demandes (art. 6.1.f)",
    duree: "3 ans après le dernier échange",
  },
  {
    finalite: "Sécurité du Service, prévention des abus et des fraudes",
    donnees: "Adresse IP, journaux techniques de connexion et d'erreur, compteurs d'usage quotidiens",
    base: "Intérêt légitime à sécuriser le Service (art. 6.1.f)",
    duree: "12 mois au plus",
  },
];

export default function Confidentialite() {
  const e = MARQUE.editeur;
  return (
    <>
      <h1>Politique de confidentialité</h1>
      <p>
        Cette politique explique comment <Valeur v={e.raisonSociale} /> (« l'Éditeur ») traite les données personnelles dans le cadre du site et
        du service {MARQUE.nom} (« le Service »), conformément au règlement (UE) 2016/679 (« RGPD ») et à la loi Informatique et Libertés.
      </p>

      <h2>1. Deux rôles distincts</h2>
      <ul>
        <li>
          <strong>Responsable de traitement</strong> : l'Éditeur, pour les données des utilisateurs du Service (compte, abonnement, support,
          sécurité). C'est l'objet de la présente politique.
        </li>
        <li>
          <strong>Sous-traitant</strong> : l'Éditeur, pour les données que le Client enregistre dans le Service au sujet de ses propres clients,
          fournisseurs, salariés ou partenaires. Le Client en est responsable de traitement ; les engagements de l'Éditeur figurent dans l'
          <Link href="/legal/sous-traitance">accord de sous-traitance</Link>.
        </li>
      </ul>

      <h2>2. Contact</h2>
      <p>
        Pour toute question ou demande relative à vos données : <a href={`mailto:${MARQUE.emailSupport}`}>{MARQUE.emailSupport}</a> ou par
        courrier à <Valeur v={e.siege} />.{" "}
        <mark className="a-completer">[À COMPLÉTER : délégué à la protection des données s'il en est désigné un, et son contact]</mark>
      </p>

      <h2>3. Finalités, données, bases légales et durées</h2>
      <div className="overflow-x-auto">
        <table>
          <thead>
            <tr>
              <th scope="col">Finalité</th>
              <th scope="col">Données</th>
              <th scope="col">Base légale</th>
              <th scope="col">Durée de conservation</th>
            </tr>
          </thead>
          <tbody>
            {TRAITEMENTS.map((t) => (
              <tr key={t.finalite}>
                <td>{t.finalite}</td>
                <td>{t.donnees}</td>
                <td>{t.base}</td>
                <td>{t.duree}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Le Service ne fait ni publicité ciblée, ni profilage, ni revente de données. Aucune décision produisant des effets juridiques n'est prise
        sur le seul fondement d'un traitement automatisé : les propositions issues de la lecture automatique des justificatifs sont toujours
        validées par l'utilisateur.
      </p>

      <h2>4. Conservation des documents comptables</h2>
      <p>
        Les factures et pièces comptables doivent être conservées dix ans (article L123-22 du Code de commerce) et six ans pour le droit de
        contrôle de l'administration fiscale (article L102 B du Livre des procédures fiscales). Pour les factures émises par le Client dans le
        Service, cette obligation pèse sur le Client : il dispose à tout moment des exports nécessaires (PDF Factur-X, FEC) et est invité à
        les télécharger avant toute suppression de son espace.
      </p>

      <h2>5. Destinataires et sous-traitants</h2>
      <p>
        Les données sont accessibles aux seules personnes habilitées de l'Éditeur, dans la limite de leurs fonctions, et aux prestataires
        techniques suivants, liés par contrat :
      </p>
      <div className="overflow-x-auto">
        <table>
          <thead>
            <tr>
              <th scope="col">Prestataire</th>
              <th scope="col">Rôle</th>
              <th scope="col">Localisation et garanties</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Supabase</td>
              <td>Base de données, authentification, stockage des fichiers (justificatifs, archives Factur-X)</td>
              <td>Données hébergées dans l'Union européenne. <mark className="a-completer">[À COMPLÉTER : région exacte du projet]</mark></td>
            </tr>
            <tr>
              <td>Vercel</td>
              <td>Hébergement et exécution de l'application, tâche quotidienne (factures récurrentes, relances)</td>
              <td>
                Société américaine ; traitement exécuté dans une région européenne. Transferts encadrés par le Data Privacy Framework et/ou les
                clauses contractuelles types. <mark className="a-completer">[À COMPLÉTER : région d'exécution retenue et mécanisme de transfert vérifié]</mark>
              </td>
            </tr>
            <tr>
              <td>Stripe Payments Europe</td>
              <td>Paiement et facturation des abonnements</td>
              <td>Irlande ; transferts éventuels vers les États-Unis encadrés par les garanties du RGPD.</td>
            </tr>
            <tr>
              <td>Resend</td>
              <td>Envoi des emails depuis l'application (devis, factures, relances), lorsque l'envoi direct est activé</td>
              <td>Société américaine. <mark className="a-completer">[À COMPLÉTER : région d'envoi et mécanisme de transfert vérifié]</mark></td>
            </tr>
            <tr>
              <td>Anthropic</td>
              <td>Lecture automatique des justificatifs (modèle Claude), lorsque la fonction est activée : le document déposé est transmis pour en extraire les montants</td>
              <td>
                Société américaine ; transferts encadrés par les clauses contractuelles types.{" "}
                <mark className="a-completer">[À COMPLÉTER : vérifier les conditions commerciales applicables (non-utilisation des données pour l'entraînement, durée de rétention) et le mécanisme de transfert]</mark>
              </td>
            </tr>
            <tr>
              <td><mark className="a-completer">[À COMPLÉTER : prestataire d'envoi des emails de connexion]</mark></td>
              <td>Emails d'authentification (confirmation d'adresse, mot de passe oublié)</td>
              <td><mark className="a-completer">[À COMPLÉTER]</mark></td>
            </tr>
            <tr>
              <td><mark className="a-completer">[À COMPLÉTER : plateforme agréée partenaire]</mark></td>
              <td>Transmission et réception des factures électroniques, lorsque ce raccordement est ouvert</td>
              <td><mark className="a-completer">[À COMPLÉTER]</mark></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        Lorsque le Client recherche une entreprise par son nom ou son SIREN, la recherche est transmise à l'API publique « Recherche
        d'entreprises » de l'État (recherche-entreprises.api.gouv.fr), qui renvoie des informations publiques du répertoire Sirene.
      </p>
      <p>
        Les données peuvent enfin être communiquées aux autorités habilitées lorsque la loi l'exige.
      </p>

      <h2>6. Sécurité</h2>
      <p>
        Échanges chiffrés (HTTPS), cloisonnement des données de chaque entreprise appliqué au niveau de la base de données, droits par rôle,
        accès de l'expert-comptable en lecture seule, factures émises non modifiables, archives Factur-X non remplaçables, fichiers stockés dans
        des espaces privés, plafonds d'usage contre les abus, sauvegardes assurées par l'hébergeur de données.
      </p>

      <h2>7. Vos droits</h2>
      <p>
        Vous disposez des droits d'accès, de rectification, d'effacement, de limitation, d'opposition (notamment à tout email d'information) et
        de portabilité, ainsi que du droit de définir des directives sur le sort de vos données après votre décès. Écrivez à{" "}
        <a href={`mailto:${MARQUE.emailSupport}`}>{MARQUE.emailSupport}</a> ; une réponse vous est apportée dans un délai d'un mois, prolongeable
        de deux mois pour les demandes complexes. Une preuve d'identité peut être demandée en cas de doute raisonnable.
      </p>
      <p>
        Si vous êtes un client ou un fournisseur d'un utilisateur du Service, adressez votre demande à cette entreprise, responsable du
        traitement de vos données ; l'Éditeur l'assiste pour y répondre.
      </p>
      <p>
        Vous pouvez introduire une réclamation auprès de la CNIL (3 place de Fontenoy, TSA 80715, 75334 Paris Cedex 07,{" "}
        <a href="https://www.cnil.fr" rel="noopener">www.cnil.fr</a>).
      </p>

      <h2>8. Cookies</h2>
      <p>
        Le Service n'utilise que des cookies strictement nécessaires à son fonctionnement, sans mesure d'audience ni publicité : voir la{" "}
        <Link href="/legal/cookies">politique cookies</Link>.
      </p>

      <h2>9. Modifications</h2>
      <p>Cette politique peut évoluer ; la date de version figure en bas de page. Les changements importants sont annoncés par email.</p>
    </>
  );
}
