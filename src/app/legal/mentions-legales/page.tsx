import Link from "next/link";
import { Valeur } from "@/components/vitrine/Valeur";
import { MARQUE } from "@/lib/marque";
import { metadonneesPage } from "@/lib/vitrine";

export const metadata = metadonneesPage({
  titre: "Mentions légales",
  description: `Éditeur, directeur de la publication, hébergement et propriété intellectuelle du service ${MARQUE.nom}.`,
  chemin: "/legal/mentions-legales",
});

export default function MentionsLegales() {
  const e = MARQUE.editeur;
  return (
    <>
      <h1>Mentions légales</h1>
      <p>Informations prévues par l'article 6 de la loi n° 2004-575 du 21 juin 2004 pour la confiance dans l'économie numérique (LCEN).</p>

      <h2>Éditeur du site et du service</h2>
      <ul>
        <li>Dénomination : <Valeur v={e.raisonSociale} /></li>
        <li>Forme juridique : {e.forme} au capital de <Valeur v={e.capital} /></li>
        <li>Siège social : <Valeur v={e.siege} /></li>
        <li>Immatriculation : <Valeur v={e.rcs} /></li>
        <li>TVA intracommunautaire : <Valeur v={e.tvaIntracom} /></li>
        <li>Téléphone : <Valeur v={e.telephone} /></li>
        <li>Email : <a href={`mailto:${MARQUE.emailSupport}`}>{MARQUE.emailSupport}</a></li>
        <li>Directeur de la publication : <Valeur v={e.directeurPublication} /></li>
      </ul>

      <h2>Hébergement</h2>
      <ul>
        <li>Application et site : <Valeur v={e.hebergeur} /></li>
        <li>Base de données, authentification et fichiers : <Valeur v={e.hebergeurDonnees} /></li>
        <li><mark className="a-completer">[À COMPLÉTER : numéro de téléphone ou moyen de contact de chaque hébergeur, exigé par la LCEN]</mark></li>
      </ul>

      <h2>Nature du service</h2>
      <p>
        {MARQUE.nom} est un logiciel en ligne de facturation et de tenue comptable destiné aux professionnels. L'éditeur n'exerce pas
        l'activité d'expertise comptable et ne fournit aucun conseil juridique, fiscal ou social.
      </p>
      <p>
        {MARQUE.nom} n'est pas une plateforme agréée de facturation électronique au sens de la réglementation française sur la facturation électronique (réforme 2026-2027) :
        la transmission des factures électroniques à l'administration et entre entreprises passe par une plateforme agréée partenaire.
      </p>

      <h2>Propriété intellectuelle</h2>
      <p>
        Le site, le logiciel {MARQUE.nom}, leur code, leurs textes, leur présentation et leur identité visuelle sont protégés par le droit
        d'auteur et appartiennent à l'éditeur ou font l'objet d'une licence à son profit. Toute reproduction ou représentation non autorisée
        est interdite. Les données et documents saisis par les utilisateurs restent leur propriété.
      </p>
      <p>Les polices Liberation utilisées dans les documents PDF sont distribuées sous licence SIL Open Font License.</p>

      <h2>Données personnelles et cookies</h2>
      <p>
        Voir la <Link href="/legal/confidentialite">politique de confidentialité</Link>, l'
        <Link href="/legal/sous-traitance">accord de sous-traitance</Link> et la <Link href="/legal/cookies">politique cookies</Link>.
      </p>

      <h2>Signaler un contenu</h2>
      <p>
        Tout contenu manifestement illicite peut être signalé à <a href={`mailto:${MARQUE.emailSupport}`}>{MARQUE.emailSupport}</a> en
        précisant l'adresse de la page, la nature du contenu et les motifs du signalement.
      </p>
    </>
  );
}
