import type { Metadata } from "next";
import { MARQUE } from "@/lib/marque";

export const metadata: Metadata = { title: "Mentions légales" };

export default function MentionsLegales() {
  const e = MARQUE.editeur;
  return (
    <>
      <h1>Mentions légales</h1>
      <h2>Éditeur</h2>
      <p>
        {e.raisonSociale}, {e.forme} au capital de {e.capital}, dont le siège est situé {e.siege}, immatriculée au {e.rcs}.<br />
        Directeur de la publication : {e.directeurPublication}.<br />
        Contact : <a className="text-accent" href={`mailto:${MARQUE.emailSupport}`}>{MARQUE.emailSupport}</a>
      </p>
      <h2>Hébergement</h2>
      <p>Application : {e.hebergeur}.<br />Données : {e.hebergeurDonnees}.</p>
      <h2>Propriété intellectuelle</h2>
      <p>
        Le service {MARQUE.nom}, son code, ses textes et son identité visuelle sont la propriété de l'éditeur. Toute reproduction
        non autorisée est interdite. Les données saisies par les utilisateurs restent leur propriété.
      </p>
    </>
  );
}
