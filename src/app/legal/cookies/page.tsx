import Link from "next/link";
import { MARQUE } from "@/lib/marque";
import { metadonneesPage } from "@/lib/vitrine";

export const metadata = metadonneesPage({
  titre: "Politique cookies",
  description: `${MARQUE.nom} n'utilise que des cookies strictement nécessaires (session de connexion, entreprise sélectionnée) : ni mesure d'audience, ni publicité.`,
  chemin: "/legal/cookies",
});

const COOKIES: { nom: string; role: string; duree: string }[] = [
  {
    nom: "sb-…-auth-token (éventuellement découpé en …-auth-token.0, .1)",
    role: "Maintient votre session de connexion à l'espace client (jetons d'authentification).",
    duree: "Durée de la session ; renouvelé tant que vous restez connecté, supprimé à la déconnexion",
  },
  {
    nom: "sb-…-auth-token-code-verifier",
    role: "Sécurise le retour depuis un lien de confirmation d'adresse ou de réinitialisation du mot de passe.",
    duree: "Le temps de l'opération",
  },
  {
    nom: "entreprise_courante",
    role: "Mémorise l'entreprise sélectionnée lorsque votre compte en gère plusieurs.",
    duree: "12 mois",
  },
];

export default function Cookies() {
  return (
    <>
      <h1>Politique cookies</h1>
      <p>
        Un cookie est un petit fichier déposé par un site dans votre navigateur. {MARQUE.nom} n'utilise que des cookies strictement nécessaires
        au fonctionnement du Service. Conformément à l'article 82 de la loi Informatique et Libertés et aux recommandations de la CNIL, ces
        cookies sont dispensés de consentement : c'est pourquoi aucun bandeau ne vous le demande.
      </p>

      <h2>Cookies utilisés</h2>
      <div className="overflow-x-auto">
        <table>
          <thead>
            <tr>
              <th scope="col">Cookie</th>
              <th scope="col">Finalité</th>
              <th scope="col">Durée</th>
            </tr>
          </thead>
          <tbody>
            {COOKIES.map((c) => (
              <tr key={c.nom}>
                <td>{c.nom}</td>
                <td>{c.role}</td>
                <td>{c.duree}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>Les pages publiques (accueil, tarifs, informations légales) ne déposent aucun cookie tant que vous ne vous connectez pas.</p>

      <h2>Ce que nous n'utilisons pas</h2>
      <ul>
        <li>Aucun cookie ni traceur de mesure d'audience, de publicité ou de réseau social.</li>
        <li>Aucune police, aucun script ni aucune image chargés depuis un service tiers sur nos pages.</li>
      </ul>

      <h2>Paiement</h2>
      <p>
        La souscription d'un abonnement s'effectue sur la page de paiement hébergée par Stripe, qui y dépose ses propres cookies, notamment
        de prévention de la fraude, selon sa politique disponible sur le site de Stripe.
      </p>

      <h2>Paramétrer votre navigateur</h2>
      <p>
        Vous pouvez supprimer ou bloquer les cookies depuis les réglages de votre navigateur. Bloquer les cookies ci-dessus empêche toutefois
        la connexion à votre espace.
      </p>

      <h2>En savoir plus</h2>
      <p>
        Voir la <Link href="/legal/confidentialite">politique de confidentialité</Link> ou écrivez à{" "}
        <a href={`mailto:${MARQUE.emailSupport}`}>{MARQUE.emailSupport}</a>.
      </p>
    </>
  );
}
