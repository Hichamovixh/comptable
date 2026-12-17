import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Aide" };

type Guide = {
  id: string;
  titre: string;
  resume: string;
  etapes: ReactNode[];
  aSavoir?: ReactNode[];
  liens: { href: string; libelle: string }[];
};

/** Lien interne dans le texte d'un guide. */
function L({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="text-accent underline-offset-2 hover:underline">
      {children}
    </Link>
  );
}

const GUIDES: Guide[] = [
  {
    id: "demarrer",
    titre: "Bien démarrer",
    resume: "Votre entreprise, vos mentions légales et votre IBAN : 10 minutes une fois pour toutes.",
    etapes: [
      <>À la création du compte, saisissez votre <strong>SIREN</strong> (9 chiffres, sur votre Kbis ou votre avis de situation Insee) : raison sociale, adresse, code APE et numéro de TVA intracommunautaire sont récupérés dans l&apos;annuaire officiel. Si l&apos;annuaire ne répond pas, complétez à la main.</>,
      <>Ouvrez <L href="/parametres">Entreprise</L> et vérifiez la forme juridique, le capital, la ville du greffe (RCS), l&apos;imposition des bénéfices (IS ou IR) et le régime de TVA (franchise, réel simplifié ou réel normal).</>,
      <>Renseignez les dates de votre <strong>exercice comptable</strong> (souvent du 1er janvier au 31 décembre) et votre délai de paiement habituel (60 jours maximum).</>,
      <>Ajoutez votre <strong>IBAN</strong> et votre BIC : ils sont imprimés sur vos factures, avec un QR code qui pré-remplit le virement chez votre client.</>,
      <>Vous gérez plusieurs sociétés ? Le menu déroulant en haut de la navigation permet de passer de l&apos;une à l&apos;autre, ou d&apos;en ajouter une.</>,
      <>Vous venez d&apos;un autre logiciel ou d&apos;Excel ? <L href="/clients/import">Importez vos clients</L> et <L href="/catalogue/import">votre catalogue</L> depuis un fichier CSV : séparateur et encodage détectés, colonnes reconnues automatiquement (modifiables), aperçu ligne par ligne avec les erreurs (SIREN invalide, nom vide, taux de TVA non autorisé…) et les doublons (même SIREN ou même nom), à ignorer ou à mettre à jour. Modèles CSV téléchargeables sur chaque page.</>,
      <>Votre société existait avant ? Dans <L href="/etats/reprise">Bilan &amp; clôture › Reprise N-1</L>, importez la balance de clôture de l&apos;exercice précédent (compte, débit, crédit) : elle doit être équilibrée ; les soldes deviennent les à-nouveaux de votre premier exercice dans l&apos;application.</>,
    ],
    aSavoir: [
      <>Ne changez plus le préfixe des factures après la première facture de l&apos;année : la numérotation doit rester continue.</>,
      <>Le tableau de bord affiche l&apos;assistant « Pour bien démarrer » : chaque étape (mentions légales, IBAN, clients, première facture, banque, reprise N-1, expert-comptable) se coche d&apos;elle-même quand elle est faite. Bouton « Masquer » pour le replier.</>,
    ],
    liens: [{ href: "/parametres", libelle: "Ouvrir Entreprise" }],
  },
  {
    id: "devis",
    titre: "Faire un devis et le faire accepter en ligne",
    resume: "Préparez le devis, envoyez un lien sécurisé : votre client l'accepte en ligne, sans créer de compte.",
    etapes: [
      <>Cliquez sur <L href="/devis/nouveau">Nouveau devis</L>. Choisissez le client, ou « + Nouveau client » : recherchez l&apos;entreprise par son nom ou son SIREN, ou cochez « Particulier ». Le client est enregistré pour la suite.</>,
      <>Ajoutez vos lignes (désignation, quantité, unité, prix HT, TVA). Vos prestations déjà facturées sont proposées dès les premières lettres, avec leur prix : c&apos;est le <L href="/catalogue">catalogue</L>, qui se remplit tout seul.</>,
      <>Enregistrez, puis cliquez sur <strong>Envoyer</strong> : un lien sécurisé et un message prêt sont générés. Envoyez-le depuis votre messagerie, par WhatsApp, en copiant le lien, ou directement depuis l&apos;application si l&apos;envoi d&apos;emails est configuré.</>,
      <>Votre client ouvre le lien, consulte et télécharge le PDF, puis clique sur « Accepter le devis » (nom, case « Bon pour accord ») ou le décline en indiquant un motif. Son nom, la date et l&apos;heure sont conservés comme preuve.</>,
      <>Sur la fiche du devis, vous voyez quand il a été envoyé, combien de fois il a été consulté, et qui l&apos;a accepté. Cliquez ensuite sur <strong>Convertir en facture</strong> : une facture brouillon reprend toutes les lignes.</>,
    ],
    aSavoir: [
      <>Un devis converti en facture n&apos;est plus modifiable. « Dupliquer » permet d&apos;en repartir pour un nouveau devis.</>,
      <>« ↺ Reprendre le dernier » recopie les lignes du dernier document du client choisi.</>,
    ],
    liens: [
      { href: "/devis/nouveau", libelle: "Nouveau devis" },
      { href: "/devis", libelle: "Mes devis" },
    ],
  },
  {
    id: "factures",
    titre: "Émettre une facture",
    resume: "Brouillon modifiable, puis émission : numéro définitif, document figé et PDF Factur-X.",
    etapes: [
      <>Cliquez sur <L href="/factures/nouvelle">Nouvelle facture</L> (ou convertissez un devis). Indiquez la nature de l&apos;opération (services, biens ou mixte), la date ou la période de la prestation et, si besoin, une échéance (sinon votre délai par défaut s&apos;applique).</>,
      <>Tant qu&apos;elle est en <strong>brouillon</strong>, la facture n&apos;a pas de numéro et reste modifiable. « Aperçu » montre le rendu final.</>,
      <>Cliquez sur <strong>Émettre</strong> en choisissant la date d&apos;émission : la facture reçoit son numéro définitif (suite continue, sans trou) et ne peut plus être modifiée ni supprimée.</>,
      <>Envoyez-la avec le bouton <strong>Envoyer</strong> (lien sécurisé, comme pour les devis), ou téléchargez le PDF.</>,
      <>Quand le client paie, enregistrez l&apos;encaissement sur la facture (date, montant, mode) ou rapprochez le virement depuis <L href="/banque">Banque</L>. Les paiements partiels sont acceptés.</>,
    ],
    aSavoir: [
      <>Une erreur sur une facture émise ? Cliquez sur <strong>Créer un avoir</strong> : un avoir brouillon est préparé, à ajuster puis à émettre. Refaites ensuite une facture correcte (« Dupliquer » aide).</>,
      <>Les mentions obligatoires (SIREN, RCS, TVA, échéance, pénalités de retard, indemnité forfaitaire de 40 € entre professionnels, franchise en base…) sont ajoutées automatiquement d&apos;après vos paramètres.</>,
    ],
    liens: [
      { href: "/factures/nouvelle", libelle: "Nouvelle facture" },
      { href: "/factures", libelle: "Mes factures" },
    ],
  },
  {
    id: "plateforme-agreee",
    titre: "Facture électronique (plateforme agréée)",
    resume: "Recevoir vos factures fournisseurs (obligatoire depuis septembre 2026) et transmettre vos factures (septembre 2027 pour les PME).",
    etapes: [
      <>Un administrateur active la facture électronique dans <L href="/parametres#facture-electronique">Entreprise</L> et vérifie l&apos;adresse de facturation électronique (en général votre SIREN), puis « Vérifier ma présence dans l&apos;annuaire ».</>,
      <>Les factures de vos fournisseurs arrivent dans <L href="/factures-recues">Factures reçues</L> : fournisseur, montants, TVA et aperçu du PDF sont lus automatiquement.</>,
      <><strong>Accepter</strong> crée la dépense pré-remplie (catégorie proposée, PDF joint en justificatif) ; <strong>Refuser</strong> demande un motif, transmis au fournisseur par la plateforme.</>,
      <>Formats lus : Factur-X / CII et UBL 2.1. Une facture en devise étrangère est convertie en euros avec le taux qu&apos;elle fournit, sinon avec celui que vous indiquez à l&apos;acceptation. Un <strong>avoir fournisseur</strong> accepté diminue la charge et la TVA déductible (écritures dans le journal, pièce « AVF-… ») et renvoie à la facture d&apos;origine quand elle est retrouvée.</>,
      <>Sur une facture émise à un client professionnel français, le bloc « Facture électronique » permet de la <strong>transmettre</strong> par la plateforme, puis d&apos;en suivre le statut : déposée, reçue, mise à disposition, approuvée ou refusée, encaissée.</>,
      <>Les statuts sont actualisés chaque jour automatiquement (bouton « Actualiser le statut » pour le faire tout de suite) ; l&apos;encaissement est déclaré dès que la facture est soldée.</>,
    ],
    aSavoir: [
      <>Une facture ne peut être transmise qu&apos;une fois ; en cas de rejet par la plateforme, corrigez si besoin (avoir) et renvoyez-la.</>,
      <>Les factures à des particuliers ou à des clients étrangers ne passent pas par la facture électronique : leurs données relèvent de l&apos;<L href="/e-reporting">e-reporting</L>.</>,
      <>L&apos;expert-comptable invité consulte les factures reçues et les statuts, sans pouvoir les traiter.</>,
    ],
    liens: [
      { href: "/factures-recues", libelle: "Factures reçues" },
      { href: "/parametres#facture-electronique", libelle: "Activer" },
    ],
  },
  {
    id: "e-reporting",
    titre: "E-reporting (ventes aux particuliers, international, encaissements)",
    resume: "Déclarer à l'administration, par la plateforme agréée, les opérations qui ne passent pas par une facture électronique entre entreprises françaises.",
    etapes: [
      <>La page <L href="/e-reporting">E-reporting</L> calcule pour chaque période : les <strong>données de transaction</strong> (ventes aux particuliers totalisées par jour et par taux, ventes à des clients étrangers et achats auprès de fournisseurs étrangers, facture par facture) et les <strong>données de paiement</strong> (encaissements des prestations de services vendues à des particuliers).</>,
      <>La fréquence dépend de votre régime de TVA (décade, mois ou deux mois) ; un administrateur peut la modifier, choisir la date de début et activer la transmission automatique.</>,
      <>Une fois la période terminée, « Transmettre » envoie la déclaration ; la tâche quotidienne le fait seule si la transmission automatique est activée. Le statut (déposée, acceptée, rejetée) est suivi chaque jour.</>,
      <>Déclarez vos dépenses payées à un fournisseur étranger dans la section « Achats auprès de fournisseurs étrangers » (pays, numéro de TVA). Les factures reçues d&apos;un fournisseur identifié par un numéro de TVA étranger sont reprises automatiquement.</>,
    ],
    aSavoir: [
      <>Une facture ou un encaissement saisi après la transmission est signalé sur la période (« Données modifiées ») : « Retransmettre » envoie une déclaration rectificative. Après un rejet, corrigez puis retransmettez.</>,
      <>Les ventes à des professionnels français (avec SIREN) passent par la facture électronique, et leurs encaissements par le statut « encaissée » : elles ne figurent pas dans l&apos;e-reporting. Un client professionnel sans SIREN est traité comme un particulier : renseignez son SIREN.</>,
      <>Les fréquences et délais appliqués sont ceux connus à ce jour : vérifiez-les auprès de votre plateforme agréée ou de votre expert-comptable.</>,
    ],
    liens: [
      { href: "/e-reporting", libelle: "E-reporting" },
      { href: "/parametres#facture-electronique", libelle: "Activer la facture électronique" },
    ],
  },
  {
    id: "facture-electronique",
    titre: "Facture électronique (Factur-X) et QR code de virement",
    resume: "Chaque facture émise est produite au format Factur-X, le format hybride PDF + données de la facture électronique.",
    etapes: [
      <>À l&apos;émission, l&apos;application génère un <strong>PDF Factur-X</strong> : un PDF lisible qui contient aussi les données structurées de la facture (XML au profil EN 16931). Il est archivé tel quel et ne change plus.</>,
      <>Sur la facture, « Télécharger (Factur-X) » donne ce PDF ; « XML » donne les données seules, si un logiciel ou une plateforme vous les demande.</>,
      <>Si votre IBAN est renseigné, un <strong>QR code de virement</strong> (norme européenne EPC) figure sur la facture : PDF, impression et page en ligne du client. En le scannant avec son application bancaire, votre client retrouve bénéficiaire, IBAN, montant et numéro de facture déjà remplis.</>,
    ],
    aSavoir: [
      <>Calendrier de la réforme : toutes les entreprises doivent pouvoir recevoir des factures électroniques depuis le 1er septembre 2026 ; l&apos;émission devient obligatoire pour les PME, TPE et micro-entreprises au 1er septembre 2027.</>,
      <>L&apos;application produit le format attendu, mais ne transmet pas encore vos factures à une plateforme agréée : cette transmission reste à faire par vos soins le moment venu.</>,
      <>Pas de QR code sur les avoirs (il n&apos;y a rien à payer).</>,
    ],
    liens: [{ href: "/parametres", libelle: "Renseigner mon IBAN" }],
  },
  {
    id: "acomptes",
    titre: "Demander un acompte",
    resume: "Facturez une partie du devis à la commande ; la facture finale déduit automatiquement les acomptes.",
    etapes: [
      <>Ouvrez le devis concerné (non refusé, pas encore facturé). Dans le bloc <strong>Acomptes</strong>, indiquez le pourcentage (30 % par défaut) et cliquez sur « Créer la facture d&apos;acompte ».</>,
      <>Une facture d&apos;acompte brouillon est créée (une ligne par taux de TVA) : émettez-la et envoyez-la comme une facture normale.</>,
      <>Vous pouvez demander plusieurs acomptes, dans la limite du montant du devis.</>,
      <>Une fois le travail terminé, cliquez sur <strong>Facture de solde</strong> sur le devis : chaque acompte émis y est déduit, pour que le chiffre d&apos;affaires, la TVA et le reste dû soient justes.</>,
    ],
    aSavoir: [<>La facture de solde ne peut pas être créée tant qu&apos;une facture d&apos;acompte est encore en brouillon : émettez-la ou supprimez-la d&apos;abord.</>],
    liens: [{ href: "/devis", libelle: "Mes devis" }],
  },
  {
    id: "recurrentes",
    titre: "Factures récurrentes",
    resume: "Abonnement, maintenance, forfait : la facture se crée toute seule chaque mois, trimestre ou année.",
    etapes: [
      <>Ouvrez <L href="/factures/recurrentes/nouveau">Nouvelle récurrence</L>, ou cliquez sur « Rendre récurrente » depuis une facture émise.</>,
      <>Choisissez le client, la fréquence, le jour de facturation (1 à 28), la date de la prochaine facture et, si besoin, une date de fin.</>,
      <>Écrivez <strong>{"{periode}"}</strong> dans l&apos;objet ou les lignes : il est remplacé automatiquement (« décembre 2026 », « T1 2027 »…).</>,
      <>Choisissez l&apos;automatisation : facture émise automatiquement, ou simple brouillon à vérifier. L&apos;envoi automatique par email avec le PDF n&apos;est proposé que si l&apos;envoi d&apos;emails est configuré.</>,
    ],
    aSavoir: [
      <>Une période manquée est rattrapée au passage suivant, sans créer de doublon.</>,
      <>« Suspendre » met la récurrence en pause ; « Générer maintenant » crée tout de suite la facture de la prochaine période.</>,
      <>Si une émission automatique échoue, la récurrence est marquée « À vérifier » et la facture reste en brouillon.</>,
    ],
    liens: [{ href: "/factures/recurrentes", libelle: "Mes récurrences" }],
  },
  {
    id: "relances",
    titre: "Relancer les impayés",
    resume: "Trois niveaux de relance, avec des messages déjà rédigés.",
    etapes: [
      <>Les factures impayées apparaissent dans <L href="/relances">Relances</L> (et sur le tableau de bord) : rappel courtois à J+3 après l&apos;échéance, relance ferme à J+15 (rappel des pénalités de retard et, pour un client professionnel, de l&apos;indemnité de 40 €), dernier rappel avant recouvrement à J+30.</>,
      <>Cliquez sur <strong>Relancer</strong> : le message est prêt (montant, échéance, lien vers la facture et IBAN s&apos;il est renseigné). Relisez-le et adaptez-le si besoin.</>,
      <>Envoyez-le depuis votre messagerie (ou directement si l&apos;envoi d&apos;emails est configuré), ou notez que vous avez relancé par téléphone ou courrier : la relance est ajoutée à l&apos;historique.</>,
    ],
    aSavoir: [<>Un administrateur peut activer les <strong>relances automatiques</strong> : chaque matin, les relances dues partent par email. Cette option nécessite que l&apos;envoi d&apos;emails soit configuré.</>],
    liens: [{ href: "/relances", libelle: "Ouvrir Relances" }],
  },
  {
    id: "depenses",
    titre: "Dépenses et justificatifs",
    resume: "Chaque achat de l'entreprise, avec sa facture ou son ticket : c'est ce qui réduit votre résultat et vous fait récupérer la TVA.",
    etapes: [
      <>Dans <L href="/depenses">Dépenses</L>, joignez le justificatif (PDF ou photo, 10 Mo maximum ; sur téléphone, vous pouvez photographier le ticket directement).</>,
      <>Si la lecture automatique est activée sur votre espace, les champs se remplissent tout seuls à partir du justificatif : vérifiez-les avant d&apos;enregistrer.</>,
      <>Indiquez la date, le fournisseur, la catégorie, le montant (TTC ou HT) et le taux de TVA. Cochez « Déjà payée » si c&apos;est le cas.</>,
      <>Une dépense non payée peut être marquée payée plus tard, ou rapprochée du prélèvement dans <L href="/banque">Banque</L>.</>,
    ],
    aSavoir: [
      <>Le compteur « dépense(s) sans justificatif » vous signale les pièces manquantes : en cas de contrôle, chaque dépense doit être justifiée. Pièce retrouvée plus tard ? Le bouton « Joindre » de la colonne Justificatif l&apos;ajoute à la dépense existante, même après la clôture de l&apos;exercice (un justificatif déjà joint n&apos;est pas remplacé).</>,
      <>En franchise de TVA, la TVA payée n&apos;est pas récupérable : elle est comptée dans la charge.</>,
      <>Un achat durable de 500 € HT ou plus (ordinateur, mobilier…) se saisit avec une catégorie « Immobilisation — … » : voir <a href="#immobilisations" className="text-accent hover:underline">Immobilisations</a>.</>,
    ],
    liens: [{ href: "/depenses#nouvelle-depense", libelle: "Saisir une dépense" }],
  },
  {
    id: "banque",
    titre: "Banque : importer un relevé et rapprocher",
    resume: "Importez votre relevé : chaque opération est reliée à une facture, une dépense ou un mouvement.",
    etapes: [
      <>Dans l&apos;espace en ligne de votre banque, exportez vos opérations au format <strong>CSV</strong> (tableur), <strong>OFX</strong> ou <strong>QIF</strong>. Les formats proposés par les banques françaises sont reconnus (colonnes débit/crédit ou montant signé).</>,
      <>Dans <L href="/banque">Banque</L>, importez le fichier. Avec plusieurs comptes, le compte est reconnu grâce à l&apos;IBAN ou au numéro de compte du relevé (sinon choisissez-le). Réimporter une période qui chevauche la précédente ne crée pas de doublon.</>,
      <>Cliquez sur « Rapprocher automatiquement » : les virements dont le libellé contient le numéro de facture et le montant exact sont encaissés tout seuls.</>,
      <>Ouvrez chaque opération restante : acceptez la suggestion (facture ou dépense correspondante), choisissez une facture, créez la dépense en un clic (fournisseur et catégorie devinés) ou enregistrez un « autre mouvement » (apport, TVA, impôt, rémunération, dividendes…).</>,
      <>« Ignorer » écarte une opération sans rien enregistrer. Tout traitement peut être annulé depuis l&apos;onglet « Traitées ».</>,
    ],
    aSavoir: [
      <>Comparez le « Solde bancaire en comptabilité » au solde de votre relevé : un écart signale une opération oubliée.</>,
      <>Plusieurs comptes bancaires : ajoutez-les dans <L href="/banque/comptes">Banque › Comptes bancaires</L> (libellé, banque, IBAN, BIC). Chacun reçoit son compte comptable 5121xx ; le compte par défaut reçoit les encaissements et paiements sans choix explicite, et son IBAN figure sur les factures, sauf si vous choisissez un autre « Compte de règlement » sur la facture.</>,
      <>Un virement entre deux de vos comptes s&apos;enregistre une seule fois (« Virements internes » ou « Virement interne » sur l&apos;opération du relevé) : il passe par le compte 580000 et n&apos;est ni une recette ni une dépense. Un compte qui a des écritures ne se supprime pas : archivez-le une fois son solde à zéro.</>,
      <>Les relevés s&apos;importent à la main (pas de synchronisation automatique).</>,
    ],
    liens: [{ href: "/banque", libelle: "Ouvrir Banque" }],
  },
  {
    id: "tva",
    titre: "TVA : France et clients étrangers",
    resume: "Les montants à reporter sur votre déclaration, calculés à partir de vos factures et dépenses.",
    etapes: [
      <>La page <L href="/tva">TVA</L> totalise, par mois, trimestre ou année, la TVA collectée (par taux) et la TVA déductible, avec le montant à payer ou le crédit. Reportez ces montants sur votre déclaration (CA3 ou CA12) dans votre espace professionnel impots.gouv.fr.</>,
      <>Par défaut, la TVA sur les prestations de services est due à l&apos;encaissement ; si vous avez opté pour les débits, cochez l&apos;option dans <L href="/parametres">Entreprise</L>. La TVA déductible est retenue à la date de paiement des dépenses.</>,
      <>En <strong>franchise en base</strong>, aucune TVA n&apos;est facturée et la mention « TVA non applicable, art. 293 B du CGI » est ajoutée. La page TVA affiche votre chiffre d&apos;affaires de l&apos;année pour surveiller le seuil.</>,
      <><strong>Client étranger</strong> : sur la fiche client, le régime de TVA est proposé d&apos;après le pays (ou choisi à la main) : entreprise de l&apos;UE pour des services (autoliquidation), livraison de biens dans l&apos;UE (exonérée), ou hors UE (export). La TVA passe alors à 0 % et la mention légale est ajoutée automatiquement.</>,
      <>Pour un client professionnel de l&apos;UE, son numéro de TVA intracommunautaire est obligatoire : la facture ne peut pas être émise sans lui.</>,
    ],
    aSavoir: [
      <>L&apos;application prépare les chiffres mais ne dépose pas vos déclarations, ni la déclaration européenne de services (DES).</>,
      <>Non gérés automatiquement : les ventes à distance de biens à des particuliers de l&apos;UE (guichet OSS) et l&apos;autoliquidation de vos achats auprès de fournisseurs étrangers.</>,
    ],
    liens: [{ href: "/tva", libelle: "Ouvrir TVA" }],
  },
  {
    id: "declarations",
    titre: "Préparer ses déclarations fiscales (CA3, CA12, 2033, 2065, IS)",
    resume: "Chaque case calculée depuis votre comptabilité, avec le détail des comptes, des contrôles et un export : il ne reste qu'à recopier.",
    etapes: [
      <>Ouvrez <L href="/declarations/tva">Déclarations › TVA</L> : CA3 mensuelle ou trimestrielle (réel normal) ou CA12 annuelle (réel simplifié, CA12E sur l&apos;exercice). Ventes par taux, opérations intracommunautaires et export (selon le régime du client), TVA déductible sur immobilisations et sur autres biens et services, crédit reporté de la déclaration précédente et, pour la CA12, acomptes de juillet et décembre (saisis ou estimés).</>,
      <>Lisez les <strong>contrôles</strong> : TVA collectée comparée aux comptes 4457, TVA déductible aux comptes 4456, bases × taux, opérations hors France à 0 %. Une erreur bloque la liquidation ; une information explique un écart normal (TVA sur encaissements, dépense payée plus tard).</>,
      <>Cliquez sur <strong>Liquider la TVA</strong> une fois la période terminée : l&apos;écriture d&apos;OD (445710 / 445660 / 445670) est passée et la période de TVA est <strong>verrouillée</strong> (encaissements, dépenses avec TVA et émissions datés de la période refusés). Un administrateur peut annuler la dernière liquidation. Payez ensuite depuis Banque (« Paiement de TVA »).</>,
      <>Après la clôture, ouvrez <L href="/declarations/liasse">Déclarations › Liasse</L> : 2033-A (bilan), 2033-B (compte de résultat et résultat fiscal), 2033-C (immobilisations et amortissements), 2033-D (provisions et déficits) et récapitulatif 2065. L&apos;IS comptabilisé et les amendes (6712) sont réintégrés automatiquement ; saisissez les autres réintégrations et déductions, les déficits antérieurs et les crédits d&apos;impôt : ils sont mémorisés pour l&apos;exercice.</>,
      <><L href="/declarations/is">Déclarations › Acomptes d&apos;IS</L> calcule les quatre acomptes (si l&apos;IS de l&apos;exercice précédent dépasse 3 000 €), le solde (relevé 2572) et le calendrier, y compris pour un exercice décalé.</>,
      <>Chaque déclaration s&apos;imprime (ou s&apos;enregistre en PDF) et s&apos;exporte en CSV avec, pour chaque case, les comptes et les pièces d&apos;origine.</>,
    ],
    aSavoir: [
      <>Les numéros de lignes et de cases sont indicatifs (établis pour le millésime 2026) : vérifiez-les sur le formulaire du millésime en cours. Les montants se déclarent à l&apos;euro (colonne « À déclarer »).</>,
      <>Rien n&apos;est déposé par l&apos;application (pas d&apos;EDI) : la télédéclaration se fait dans votre espace professionnel impots.gouv.fr ou par votre expert-comptable, qui peut consulter ces écrans en lecture seule.</>,
      <>Non gérés : autoliquidation des achats auprès de fournisseurs étrangers, ventes à distance (OSS), remboursement de crédit de TVA, taxes assimilées, liasse 2050 (réel normal), plus-values de cession.</>,
    ],
    liens: [
      { href: "/declarations", libelle: "Ouvrir Déclarations" },
      { href: "/declarations/liasse", libelle: "Liasse 2033" },
    ],
  },
  {
    id: "trajets",
    titre: "Indemnités kilométriques",
    resume: "Vous utilisez votre véhicule personnel pour l'entreprise : faites-vous rembourser au barème fiscal.",
    etapes: [
      <>Dans <L href="/trajets">Trajets (IK)</L>, déclarez le véhicule : nom, puissance fiscale (case P.6 de la carte grise) et, s&apos;il est 100 % électrique, cochez la case (+20 %).</>,
      <>Notez chaque déplacement professionnel : date, motif (client, rendez-vous…), départ, arrivée et distance. « Aller-retour » double les kilomètres. Vos motifs fréquents sont proposés à la saisie.</>,
      <>Le mois terminé, cliquez sur « Générer la note de frais » : une dépense à rembourser est créée au montant du barème, progressif sur l&apos;année civile.</>,
      <>Remboursez-vous par virement, puis rapprochez ce virement de la dépense dans <L href="/banque">Banque</L>.</>,
    ],
    aSavoir: [<>Le journal des trajets sert de justificatif en cas de contrôle. Un trajet déjà inclus dans une note de frais n&apos;est plus modifiable.</>],
    liens: [{ href: "/trajets", libelle: "Ouvrir Trajets" }],
  },
  {
    id: "immobilisations",
    titre: "Immobilisations et amortissements",
    resume: "Un achat durable n'est pas une charge de l'année : son coût est réparti sur sa durée d'utilisation.",
    etapes: [
      <>Saisissez l&apos;achat dans <L href="/depenses#nouvelle-depense">Dépenses</L> avec une catégorie « Immobilisation — … » (matériel informatique, logiciel, mobilier, véhicule). La fiche est créée automatiquement.</>,
      <>Dans <L href="/immobilisations">Immobilisations</L>, vérifiez le libellé et la durée d&apos;amortissement (par exemple 3 ans pour un ordinateur, 10 ans pour du mobilier). Le plan d&apos;amortissement linéaire s&apos;affiche année par année.</>,
      <>À la clôture, sur <L href="/etats">Bilan &amp; clôture</L>, cliquez sur « Comptabiliser les dotations » : l&apos;amortissement de l&apos;exercice est enregistré, une seule fois.</>,
    ],
    aSavoir: [<>La durée n&apos;est plus modifiable après la première dotation comptabilisée.</>],
    liens: [{ href: "/immobilisations", libelle: "Ouvrir Immobilisations" }],
  },
  {
    id: "cloture",
    titre: "Clôturer l'exercice et affecter le résultat",
    resume: "Une fois par an : vérifier, figer les comptes, puis décider de l'usage du bénéfice.",
    etapes: [
      <>Ouvrez <L href="/etats">Bilan &amp; clôture</L> et traitez la liste « Préparer la clôture » : brouillons à émettre, opérations bancaires à rapprocher, justificatifs manquants, impayés anciens, amortissements.</>,
      <>Si votre société est à l&apos;IS, cliquez sur « Comptabiliser l&apos;IS » (estimation au taux PME de 15 % jusqu&apos;à 42 500 €, puis 25 %). Faites valider le montant définitif par un expert-comptable.</>,
      <>Une fois l&apos;exercice terminé, un administrateur clique sur <strong>Clôturer l&apos;exercice</strong>. Le résultat est figé, les opérations de la période ne sont plus modifiables et les soldes sont repris à l&apos;ouverture de l&apos;exercice suivant. Les exercices se clôturent dans l&apos;ordre.</>,
      <>Après la décision de l&apos;associé unique ou de l&apos;assemblée (dans les 6 mois), enregistrez l&apos;<strong>affectation du résultat</strong> : réserve légale (5 % du bénéfice proposés, jusqu&apos;à atteindre 10 % du capital), dividendes et report à nouveau.</>,
      <>Au versement des dividendes, rapprochez le virement dans <L href="/banque">Banque</L> avec « Paiement de dividendes ».</>,
    ],
    aSavoir: [
      <>Un administrateur peut rouvrir le dernier exercice clôturé tant que le résultat n&apos;est pas affecté (à faire uniquement avant le dépôt des comptes).</>,
      <>Le bilan et le compte de résultat affichés sont simplifiés : les comptes annuels officiels et la liasse fiscale restent à établir et à déposer, par exemple par votre expert-comptable à partir du FEC.</>,
    ],
    liens: [{ href: "/etats", libelle: "Ouvrir Bilan & clôture" }],
  },
  {
    id: "expert-comptable",
    titre: "Travailler avec son expert-comptable",
    resume: "Donnez-lui un accès en lecture seule à vos chiffres et au FEC ; s'il suit plusieurs clients, il les retrouve tous dans son espace cabinet.",
    etapes: [
      <>Dans <L href="/equipe">Équipe</L> (réservé aux administrateurs), saisissez son email et choisissez le rôle « Expert-comptable (lecture seule + FEC) ».</>,
      <>Aucun email n&apos;est envoyé automatiquement : prévenez-le et donnez-lui l&apos;adresse de l&apos;application. Il se connecte, ou crée son compte, avec exactement cet email, et accède alors à votre entreprise.</>,
      <>Il consulte tout (factures, dépenses et justificatifs, banque, TVA, journal, bilan) sans rien pouvoir modifier, et peut exporter le FEC lui-même.</>,
      <><strong>Côté cabinet</strong> : avec un seul compte, l&apos;expert-comptable invité par plusieurs clients ouvre l&apos;<L href="/cabinet">espace cabinet</L> (menu « Cabinet › Mes entreprises »). Un tableau réunit toutes ses entreprises : exercice en cours, CA HT et résultat à date, opérations bancaires non rapprochées, dépenses sans justificatif, factures en brouillon, TVA de la période en cours, état de clôture de l&apos;exercice précédent et dernière activité.</>,
      <>Recherche par nom ou SIREN, filtres (« Avec points à traiter », « Exercice à clôturer »…) et tri par colonne. « Ouvrir » bascule l&apos;application sur l&apos;entreprise choisie ; les boutons « FEC » téléchargent directement l&apos;export de l&apos;exercice précédent ou en cours, sans changer d&apos;entreprise.</>,
    ],
    aSavoir: [
      <>Avec l&apos;offre Solo, l&apos;expert-comptable peut être invité en plus de l&apos;utilisateur principal. Les autres rôles (membre, administrateur) servent à vos associés ou collaborateurs.</>,
      <>L&apos;espace cabinet apparaît aussi pour un dirigeant qui gère plusieurs sociétés. Chacun n&apos;y voit que les entreprises dont il est membre ; les chiffres de l&apos;exercice en cours sont provisoires.</>,
    ],
    liens: [{ href: "/equipe", libelle: "Ouvrir Équipe" }, { href: "/cabinet", libelle: "Ouvrir l'espace cabinet" }],
  },
  {
    id: "fec",
    titre: "Exporter le FEC",
    resume: "Le fichier des écritures comptables, au format exigé par l'administration fiscale.",
    etapes: [
      <>Toutes vos factures, dépenses et opérations bancaires sont traduites automatiquement en écritures comptables. Vous les retrouvez dans <L href="/journal">Journal &amp; FEC</L>, avec la balance des comptes.</>,
      <>Choisissez la période (par défaut, l&apos;exercice en cours), cliquez sur « Afficher », puis sur <strong>Exporter le FEC</strong>.</>,
      <>Le fichier téléchargé (nommé SIREN + « FEC » + date de fin, par exemple 123456789FEC20261231.txt) se transmet tel quel à votre expert-comptable, ou à l&apos;administration en cas de contrôle.</>,
    ],
    aSavoir: [<>Pour un exercice qui suit une clôture, le FEC reprend automatiquement les soldes d&apos;ouverture (à-nouveaux).</>],
    liens: [{ href: "/journal", libelle: "Ouvrir Journal & FEC" }],
  },
];

const FAQ: { q: string; r: ReactNode }[] = [
  {
    q: "Puis-je modifier ou supprimer une facture déjà émise ?",
    r: <>Non : la loi impose qu&apos;une facture émise reste intacte. Créez un avoir depuis la facture pour l&apos;annuler en tout ou partie, puis émettez une nouvelle facture si besoin.</>,
  },
  {
    q: "Comment mettre mon logo et ma couleur sur mes devis et factures ?",
    r: <>Dans <L href="/parametres#documents">Paramètres › Présentation des documents</L>, envoyez votre logo (PNG ou JPEG, 2 Mo maximum : il est vérifié puis converti sur fond blanc, sans métadonnées, pour rester conforme au format Factur-X), choisissez une couleur lisible et vos textes d&apos;introduction, de conclusion et conditions de paiement par défaut (escompte, mode de règlement). Ces textes sont repris à la création de chaque document et restent modifiables document par document ; les mentions légales obligatoires sont toujours imprimées. Une facture émise conserve son exemplaire Factur-X d&apos;origine.</>,
  },
  {
    q: "Mon client est un particulier : que changer ?",
    r: <>Lors de la création du client, cochez « Particulier (pas d&apos;entreprise) ». L&apos;indemnité forfaitaire de 40 € pour frais de recouvrement, réservée aux clients professionnels, n&apos;apparaît alors pas.</>,
  },
  {
    q: "J'ai importé deux fois le même relevé bancaire. Est-ce grave ?",
    r: <>Non : les opérations déjà importées sont reconnues et ne sont pas créées en double.</>,
  },
  {
    q: "L'application déclare-t-elle ma TVA ou mes impôts ?",
    r: <>Non. Elle calcule les montants et les échéances indicatives ; la déclaration et le paiement se font dans votre espace professionnel impots.gouv.fr (ou par votre expert-comptable).</>,
  },
  {
    q: "Que se passe-t-il à la fin de l'essai gratuit ?",
    r: <>Sans abonnement, votre espace passe en lecture seule : vos données, vos PDF et l&apos;export FEC restent accessibles, mais la création et la modification sont suspendues. Voir <L href="/abonnement">Abonnement</L>.</>,
  },
  {
    q: "Pourquoi le QR code n'apparaît-il pas sur ma facture ?",
    r: <>Il faut un IBAN valide dans <L href="/parametres">Entreprise</L>. Il n&apos;apparaît que sur les factures émises (pas sur les brouillons ni sur les avoirs).</>,
  },
  {
    q: "Une dépense payée par carte personnelle, comment l'enregistrer ?",
    r: <>Saisissez-la dans Dépenses sans cocher « Déjà payée » : elle reste due. Quand la société vous rembourse par virement, rapprochez ce virement de la dépense dans Banque.</>,
  },
  {
    q: "Pourquoi un bouton m'indique-t-il « lecture seule » ?",
    r: <>Votre rôle ne permet pas de modifier (expert-comptable, par exemple), ou l&apos;abonnement de l&apos;entreprise est inactif.</>,
  },
];

export default function PageAide() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="titre">Aide</h1>
        <p className="text-sm text-discret">
          Des guides courts pour chaque étape, sans jargon. Les liens vous emmènent directement au bon écran.
        </p>
      </div>

      <nav aria-labelledby="sommaire" className="carte">
        <h2 id="sommaire" className="mb-2 font-medium">Sommaire</h2>
        <ol className="grid list-inside list-decimal gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          {GUIDES.map((g) => (
            <li key={g.id}>
              <a href={`#${g.id}`} className="text-accent hover:underline">{g.titre}</a>
            </li>
          ))}
          <li>
            <a href="#faq" className="text-accent hover:underline">Questions fréquentes</a>
          </li>
        </ol>
      </nav>

      {GUIDES.map((g, i) => (
        <section key={g.id} id={g.id} aria-labelledby={`${g.id}-titre`} className="carte scroll-mt-20 space-y-3">
          <div>
            <h2 id={`${g.id}-titre`} className="text-lg font-semibold">
              <span className="text-discret">{i + 1}. </span>
              {g.titre}
            </h2>
            <p className="text-sm text-discret">{g.resume}</p>
          </div>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm">
            {g.etapes.map((e, j) => <li key={j}>{e}</li>)}
          </ol>
          {g.aSavoir && (
            <div className="rounded-md border border-bord bg-fond p-3 text-sm">
              <p className="mb-1 font-medium">Bon à savoir</p>
              <ul className="list-disc space-y-1 pl-5">
                {g.aSavoir.map((x, j) => <li key={j}>{x}</li>)}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {g.liens.map((l) => (
              <Link key={l.href} href={l.href} className="btn">{l.libelle}</Link>
            ))}
            <a href="#sommaire" className="ml-auto text-xs text-discret hover:underline">Retour au sommaire ↑</a>
          </div>
        </section>
      ))}

      <section id="faq" aria-labelledby="faq-titre" className="carte scroll-mt-20 space-y-2">
        <h2 id="faq-titre" className="text-lg font-semibold">Questions fréquentes</h2>
        {FAQ.map((x) => (
          <details key={x.q} className="rounded-md border border-bord p-3">
            <summary className="cursor-pointer text-sm font-medium">{x.q}</summary>
            <p className="mt-2 text-sm">{x.r}</p>
          </details>
        ))}
      </section>

      <p className="text-xs text-discret">
        Ces guides expliquent le fonctionnement de l&apos;application ; ils ne remplacent pas le conseil d&apos;un expert-comptable pour
        les décisions fiscales ou juridiques propres à votre situation.
      </p>
    </div>
  );
}
