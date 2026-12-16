import Link from "next/link";
import { Valeur } from "@/components/vitrine/Valeur";
import { MARQUE } from "@/lib/marque";
import { metadonneesPage } from "@/lib/vitrine";

export const metadata = metadonneesPage({
  titre: "Conditions générales d'utilisation",
  description: `Règles d'utilisation du service ${MARQUE.nom} : compte, accès des membres et de l'expert-comptable, responsabilités, données et sécurité.`,
  chemin: "/legal/cgu",
});

export default function Cgu() {
  const e = MARQUE.editeur;
  return (
    <>
      <h1>Conditions générales d'utilisation</h1>
      <p>
        Les présentes conditions générales d'utilisation (« CGU ») encadrent l'accès et l'utilisation du service {MARQUE.nom} (« le Service »)
        édité par <Valeur v={e.raisonSociale} /> (« l'Éditeur »). Les conditions financières (essai, abonnement, paiement, résiliation) figurent
        dans les <Link href="/legal/cgv">conditions générales de vente</Link> (« CGV »). Les CGU et les CGV forment ensemble le contrat entre
        l'Éditeur et le Client.
      </p>

      <h2>1. Définitions</h2>
      <ul>
        <li><strong>Client</strong> : la personne physique ou morale qui crée une entreprise dans le Service et souscrit, le cas échéant, un abonnement, pour les besoins de son activité professionnelle.</li>
        <li><strong>Utilisateur</strong> : toute personne disposant d'un compte : le Client, les membres qu'il invite et l'expert-comptable qu'il autorise.</li>
        <li><strong>Entreprise</strong> : l'espace propre à une société ou un entrepreneur, identifié par son SIREN, dans lequel sont enregistrées ses données.</li>
        <li><strong>Données du Client</strong> : toutes les informations et pièces saisies ou importées dans l'Entreprise (clients, fournisseurs, devis, factures, dépenses, justificatifs, relevés bancaires, écritures).</li>
      </ul>

      <h2>2. Description du Service</h2>
      <p>Le Service est un logiciel en ligne accessible depuis un navigateur. Il permet notamment :</p>
      <ul>
        <li>d'établir des devis et de les faire accepter en ligne par un lien sécurisé, d'émettre des factures, factures d'acompte et avoirs au format Factur-X (profil EN 16931) avec QR code de virement, et de les envoyer ;</li>
        <li>de suivre encaissements, retards et relances, de programmer des factures récurrentes ;</li>
        <li>d'enregistrer dépenses et justificatifs, dont la lecture automatique de justificatifs par un service d'intelligence artificielle lorsque cette fonction est activée ;</li>
        <li>d'importer des relevés bancaires (CSV, OFX) et de les rapprocher des factures et dépenses ;</li>
        <li>de préparer les montants de TVA, de produire le journal, la balance, des états financiers simplifiés, la clôture d'exercice et le fichier des écritures comptables (FEC) ;</li>
        <li>de consulter des indicateurs et simulations (trésorerie prévisionnelle, rémunération du dirigeant) ;</li>
        <li>d'inviter des membres et un expert-comptable en lecture seule, ce dernier disposant d'un espace regroupant les entreprises qui l'ont invité.</li>
      </ul>
      <p>
        Le Service n'est pas une plateforme agréée de facturation électronique. Lorsque la transmission des factures par une plateforme agréée
        est proposée, elle est assurée par une plateforme agréée partenaire, selon ses propres conditions acceptées par le Client.
      </p>

      <h2>3. Création du compte</h2>
      <ul>
        <li>Le Service est réservé aux professionnels (sociétés, entrepreneurs individuels, professions libérales) agissant pour les besoins de leur activité. Il n'est pas destiné aux consommateurs.</li>
        <li>L'Utilisateur fournit une adresse email valide, choisit un mot de passe d'au moins 10 caractères et confirme son adresse. Il garde ses identifiants confidentiels et informe l'Éditeur sans délai de toute utilisation non autorisée.</li>
        <li>Les informations de l'Entreprise (SIREN, adresse, forme juridique, capital, régime de TVA, IBAN…) peuvent être pré-remplies à partir de l'annuaire public des entreprises ; le Client les vérifie et en reste responsable, car elles figurent sur ses factures.</li>
      </ul>

      <h2>4. Membres et expert-comptable</h2>
      <ul>
        <li>Le Client peut inviter des membres selon son offre, avec un rôle (propriétaire, administrateur, membre) qui détermine leurs droits, et un expert-comptable en lecture seule.</li>
        <li>Le Client est responsable des accès qu'il accorde et de leur retrait. L'expert-comptable invité peut consulter et exporter les données de l'Entreprise, sans pouvoir les modifier.</li>
        <li>Chaque Utilisateur s'engage à respecter les présentes CGU.</li>
      </ul>

      <h2>5. Utilisation conforme</h2>
      <p>L'Utilisateur s'interdit notamment :</p>
      <ul>
        <li>d'utiliser le Service pour établir de fausses factures ou des documents trompeurs, ou à toute fin illicite ou frauduleuse ;</li>
        <li>de tenter d'accéder aux données d'une autre entreprise, de contourner les mesures de sécurité ou les limites d'usage, ou de tester la vulnérabilité du Service sans accord écrit de l'Éditeur ;</li>
        <li>de surcharger volontairement le Service, d'en extraire le contenu de manière automatisée, de le copier ou de le revendre ;</li>
        <li>de déposer des fichiers contenant des logiciels malveillants.</li>
      </ul>
      <p>
        Pour préserver le Service, certaines actions sont plafonnées par entreprise et par jour (emails envoyés, lectures automatiques de
        justificatifs, imports bancaires, liens de partage). Ces plafonds, indiqués dans l'application lorsqu'ils sont atteints, couvrent
        l'usage normal d'une petite entreprise.
      </p>

      <h2>6. Responsabilité du Client</h2>
      <ul>
        <li>
          Le Service est un outil d'aide. Le Client reste seul responsable de l'exactitude et de l'exhaustivité des données saisies, du respect
          de ses obligations de facturation, de la tenue et de l'arrêté de ses comptes, ainsi que du contenu et du dépôt de ses déclarations
          fiscales et sociales. Le Service prépare des montants ; il ne dépose aucune déclaration.
        </li>
        <li>
          Les estimations (impôt sur les sociétés, TVA, échéances, trésorerie prévisionnelle, simulateur de rémunération, états financiers
          simplifiés) sont indicatives et ne constituent pas un conseil. Elles doivent être validées par un professionnel avant toute décision.
        </li>
        <li>
          Les informations extraites automatiquement des justificatifs sont des propositions : le Client les vérifie avant de les enregistrer.
        </li>
        <li>
          Le Client conserve ses factures et pièces comptables pendant les durées légales (notamment dix ans au titre de l'article L123-22 du
          Code de commerce) et utilise pour cela les exports proposés par le Service.
        </li>
      </ul>

      <h2>7. Engagements de l'Éditeur</h2>
      <ul>
        <li>L'Éditeur fournit le Service avec diligence, dans le cadre d'une obligation de moyens, et le fait évoluer pour suivre les évolutions réglementaires raisonnablement prévisibles applicables aux fonctions proposées.</li>
        <li>
          Sécurité : données hébergées dans l'Union européenne, cloisonnement de chaque entreprise appliqué au niveau de la base de données,
          échanges chiffrés, factures émises non modifiables, archives Factur-X non remplaçables, sauvegardes assurées par l'hébergeur de données.
        </li>
        <li>
          Disponibilité : le Service est accessible en continu, sauf maintenance, mise à jour, incident chez un prestataire technique ou cas de
          force majeure. Les maintenances prévisibles sont, dans la mesure du possible, annoncées et réalisées en dehors des heures ouvrées.{" "}
          <mark className="a-completer">[À COMPLÉTER : engagement de disponibilité chiffré éventuel]</mark>
        </li>
        <li>Support : par email à <a href={`mailto:${MARQUE.emailSupport}`}>{MARQUE.emailSupport}</a>, les jours ouvrés. <mark className="a-completer">[À COMPLÉTER : délai de réponse indicatif par offre]</mark></li>
      </ul>

      <h2>8. Données personnelles</h2>
      <p>
        Les traitements réalisés par l'Éditeur pour son propre compte sont décrits dans la{" "}
        <Link href="/legal/confidentialite">politique de confidentialité</Link>. Pour les données personnelles contenues dans les Données du
        Client, le Client est responsable de traitement et l'Éditeur son sous-traitant, dans les conditions de l'
        <Link href="/legal/sous-traitance">accord de sous-traitance</Link>, qui fait partie du contrat.
      </p>

      <h2>9. Propriété</h2>
      <ul>
        <li>Le Client reste propriétaire des Données du Client. Il accorde à l'Éditeur le droit de les héberger et de les traiter dans la seule mesure nécessaire à la fourniture du Service.</li>
        <li>L'Éditeur concède au Client, pour la durée du contrat, un droit personnel, non exclusif et non transférable d'utiliser le Service. Le logiciel reste la propriété de l'Éditeur.</li>
      </ul>

      <h2>10. Suspension</h2>
      <p>
        En cas de manquement grave aux présentes CGU (fraude, atteinte à la sécurité, usage illicite), l'Éditeur peut suspendre l'accès de
        l'Utilisateur concerné, après mise en demeure restée sans effet pendant 8 jours, ou immédiatement si la sécurité du Service ou des
        tiers l'exige. Le Client conserve la possibilité d'exporter ses données, sauf décision de justice contraire.
      </p>

      <h2>11. Modification des CGU</h2>
      <p>
        L'Éditeur peut faire évoluer les CGU. Toute modification substantielle est notifiée par email au moins 30 jours avant son entrée en
        vigueur ; le Client qui la refuse peut résilier son abonnement avant cette date.
      </p>

      <h2>12. Droit applicable et litiges</h2>
      <p>
        Les CGU sont soumises au droit français. Les parties recherchent d'abord une solution amiable. À défaut, tout litige est porté devant
        le tribunal de commerce de <Valeur v={e.villeTribunal} />, y compris en cas de référé ou de pluralité de défendeurs.
      </p>
    </>
  );
}
