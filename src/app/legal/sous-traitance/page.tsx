import Link from "next/link";
import { Valeur } from "@/components/vitrine/Valeur";
import { MARQUE } from "@/lib/marque";
import { metadonneesPage } from "@/lib/vitrine";

export const metadata = metadonneesPage({
  titre: "Accord de sous-traitance des données (RGPD)",
  description: `Engagements de ${MARQUE.nom} comme sous-traitant (article 28 du RGPD) pour les données que ses clients professionnels enregistrent dans le service.`,
  chemin: "/legal/sous-traitance",
});

export default function SousTraitance() {
  const e = MARQUE.editeur;
  return (
    <>
      <h1>Accord de sous-traitance des données personnelles</h1>
      <p>
        Le présent accord (« l'Accord ») est conclu en application de l'article 28 du règlement (UE) 2016/679 (« RGPD ») entre le Client,
        responsable de traitement, et <Valeur v={e.raisonSociale} />, éditeur du service {MARQUE.nom} (« le Sous-traitant »). Il fait partie
        du contrat formé par les <Link href="/legal/cgu">CGU</Link> et les <Link href="/legal/cgv">CGV</Link>, accepté lors de la création du
        compte, et s'applique pendant toute la durée d'utilisation du Service. En cas de contradiction, l'Accord prévaut pour ce qui concerne
        les données personnelles. <mark className="a-completer">[À COMPLÉTER : modalités de signature d'un exemplaire nominatif pour les clients qui le demandent]</mark>
      </p>

      <h2>1. Description du traitement</h2>
      <div className="overflow-x-auto">
        <table>
          <tbody>
            <tr>
              <th scope="row">Objet</th>
              <td>Fourniture du Service : facturation, suivi des encaissements et des dépenses, rapprochement bancaire, comptabilité, envoi de documents et de relances, partage avec l'expert-comptable.</td>
            </tr>
            <tr>
              <th scope="row">Durée</th>
              <td>Durée du contrat, puis la période de lecture seule et de restitution prévue à l'article 7 des CGV.</td>
            </tr>
            <tr>
              <th scope="row">Nature des opérations</th>
              <td>Hébergement, enregistrement, consultation, calcul, génération de documents (PDF, Factur-X, FEC), envoi par email ou lien sécurisé, lecture automatique de justificatifs si la fonction est activée, sauvegarde, suppression.</td>
            </tr>
            <tr>
              <th scope="row">Personnes concernées</th>
              <td>Clients et prospects du Client, leurs interlocuteurs, fournisseurs, salariés ou dirigeants concernés par des notes de frais ou indemnités kilométriques, membres et expert-comptable invités.</td>
            </tr>
            <tr>
              <th scope="row">Catégories de données</th>
              <td>
                Identité et coordonnées professionnelles (nom, adresse, email, téléphone, SIREN, numéro de TVA), données de facturation et de
                paiement (montants, échéances, IBAN figurant sur les documents, libellés des relevés bancaires), justificatifs déposés, trajets
                déclarés (dates, motifs, distances), données d'acceptation des devis en ligne (nom saisi, date, heure, adresse IP), historique des
                consultations et des relances.
              </td>
            </tr>
            <tr>
              <th scope="row">Données sensibles</th>
              <td>Aucune n'est nécessaire au Service. Le Client s'abstient d'en enregistrer (santé, opinions, etc.), y compris dans les champs libres et les justificatifs.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h2>2. Instructions du Client</h2>
      <p>
        Le Sous-traitant traite les données uniquement sur instruction documentée du Client, constituée par le contrat et par l'utilisation
        des fonctions du Service. Il ne les utilise pour aucune autre finalité, ne les vend pas et ne les exploite pas à des fins commerciales.
        S'il estime qu'une instruction enfreint la réglementation, il en informe immédiatement le Client. S'il est tenu par le droit de l'Union
        ou d'un État membre de procéder à un traitement, il en informe le Client avant ce traitement, sauf interdiction légale.
      </p>

      <h2>3. Confidentialité</h2>
      <p>
        Les personnes autorisées à traiter les données sont soumises à une obligation de confidentialité et n'y accèdent que dans la mesure
        nécessaire au support, à la maintenance ou à la sécurité.
      </p>

      <h2>4. Sécurité (article 32 du RGPD)</h2>
      <ul>
        <li>Hébergement des données dans l'Union européenne ; échanges chiffrés (HTTPS).</li>
        <li>Cloisonnement de chaque entreprise appliqué par la base de données elle-même (sécurité au niveau des lignes), et non seulement par l'interface.</li>
        <li>Droits par rôle ; accès expert-comptable limité à la lecture ; invitations révocables par le Client.</li>
        <li>Intégrité : factures émises non modifiables ni supprimables, numérotation sans trou, archives Factur-X écrites une seule fois par le serveur, périodes clôturées verrouillées.</li>
        <li>Fichiers (justificatifs, archives) stockés dans des espaces privés ; liens de partage à jeton aléatoire.</li>
        <li>Plafonds d'usage quotidiens contre les abus ; clés techniques conservées uniquement côté serveur.</li>
        <li>Sauvegardes assurées par l'hébergeur de données. <mark className="a-completer">[À COMPLÉTER : fréquence et durée de rétention des sauvegardes, procédure de restauration]</mark></li>
      </ul>

      <h2>5. Sous-traitants ultérieurs</h2>
      <p>
        Le Client autorise de manière générale le recours aux sous-traitants ultérieurs listés dans la{" "}
        <Link href="/legal/confidentialite">politique de confidentialité</Link> (section « Destinataires et sous-traitants »). Le Sous-traitant
        impose à chacun des obligations de protection équivalentes au présent Accord et reste responsable envers le Client de leur respect.
        Tout ajout ou remplacement est annoncé par email au moins 30 jours à l'avance ; le Client peut s'y opposer pour un motif légitime et, à
        défaut d'accord, résilier son abonnement sans frais avant la prise d'effet.
      </p>
      <p>
        La lecture automatique des justificatifs (transmission du document au modèle d'IA d'Anthropic) et l'envoi direct d'emails (Resend) ne
        sont mis en œuvre que lorsque ces fonctions sont activées et utilisées.
      </p>

      <h2>6. Transferts hors de l'Union européenne</h2>
      <p>
        Les données sont hébergées dans l'Union européenne. Lorsqu'un sous-traitant ultérieur établi hors de l'Union peut y accéder, le
        transfert est encadré par une décision d'adéquation (dont le Data Privacy Framework UE–États-Unis pour les entreprises certifiées) ou
        par les clauses contractuelles types de la Commission européenne, complétées si nécessaire de mesures supplémentaires.
      </p>

      <h2>7. Assistance au Client</h2>
      <ul>
        <li>Droits des personnes : le Service permet de consulter, corriger, exporter et supprimer les données non figées ; le Sous-traitant aide le Client à répondre aux demandes qu'il ne peut traiter seul et lui transmet sans délai toute demande reçue directement.</li>
        <li>Le Sous-traitant fournit au Client les informations utiles à ses analyses d'impact et à la consultation éventuelle de l'autorité de contrôle.</li>
        <li>Les factures émises ne peuvent pas être effacées en cours d'exercice, conformément aux obligations comptables du Client ; une demande d'effacement est alors traitée par limitation.</li>
      </ul>

      <h2>8. Violation de données</h2>
      <p>
        Le Sous-traitant notifie au Client toute violation de données personnelles dans les meilleurs délais et au plus tard 48 heures après en
        avoir pris connaissance, par email à l'adresse du propriétaire de l'entreprise, avec les informations disponibles (nature, catégories et
        nombre approximatif de personnes et de données concernées, conséquences probables, mesures prises ou proposées), complétées au fur et à
        mesure.
      </p>

      <h2>9. Fin du traitement</h2>
      <p>
        À la fin du contrat, le Client exporte ses données (PDF, Factur-X, FEC, export complet sur demande). À l'expiration de la période
        prévue à l'article 7 des CGV, ou plus tôt sur demande écrite du Client, le Sous-traitant supprime les données et leurs copies, sous
        réserve des sauvegardes, effacées au terme de leur cycle de rotation, et des données qu'une obligation légale lui impose de conserver.
        Il confirme la suppression par écrit sur demande.
      </p>

      <h2>10. Documentation et audit</h2>
      <p>
        Le Sous-traitant tient à la disposition du Client la documentation nécessaire pour démontrer le respect du présent Accord. Le Client
        peut, à ses frais et une fois par an au plus, faire réaliser un audit par un auditeur indépendant tenu au secret, moyennant un préavis
        de 30 jours, sans perturber le Service ni porter atteinte à la sécurité ou à la confidentialité des données des autres clients. Le
        Sous-traitant tient un registre des traitements effectués pour le compte de ses clients (article 30.2 du RGPD).
      </p>

      <h2>11. Obligations du Client</h2>
      <ul>
        <li>Disposer d'une base légale pour les données qu'il enregistre et informer les personnes concernées.</li>
        <li>Ne fournir que des données nécessaires, exactes et à jour, et gérer les accès qu'il accorde.</li>
        <li>Respecter les durées de conservation applicables à ses documents comptables et exporter ses données avant leur suppression.</li>
      </ul>
    </>
  );
}
