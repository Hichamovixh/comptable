/**
 * Choix du transport des emails (module pur, testé par email-transport.test.ts).
 *
 * - « resend » (par défaut) : envoi réel via l'API Resend, si RESEND_API_KEY et EMAIL_EXPEDITEUR sont définis.
 * - « journal » (EMAIL_TRANSPORT=journal) : les emails sont enregistrés dans la table interne journal_emails
 *   (lisible seulement avec la clé secrète) au lieu d'être envoyés. Réservé aux tests :
 *   accepté hors production, ou en production (`next start` de la CI) UNIQUEMENT si l'adresse du site
 *   (NEXT_PUBLIC_SITE_URL) est locale (localhost, 127.0.0.1, [::1]). Sur un site public, la configuration est
 *   refusée : aucun email n'est envoyé ni journalisé, et l'erreur est explicite (jamais de perte silencieuse).
 */

export type EnvEmail = {
  EMAIL_TRANSPORT?: string;
  NODE_ENV?: string;
  NEXT_PUBLIC_SITE_URL?: string;
  RESEND_API_KEY?: string;
  EMAIL_EXPEDITEUR?: string;
};

export type TransportEmail =
  | { type: "resend"; cle: string; expediteur: string }
  | { type: "journal"; expediteur: string }
  | { type: "aucun"; raison: string };

const EXPEDITEUR_JOURNAL = "Compta (journal de test) <journal@localhost>";

/** Vrai si l'adresse du site désigne la machine locale. */
export function adresseLocale(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const hote = new URL(url).hostname.toLowerCase();
    return hote === "localhost" || hote === "127.0.0.1" || hote === "[::1]" || hote === "::1";
  } catch {
    return false;
  }
}

export function choisirTransport(env: EnvEmail): TransportEmail {
  const demande = (env.EMAIL_TRANSPORT ?? "").trim().toLowerCase();
  if (demande === "journal") {
    if (env.NODE_ENV === "production" && !adresseLocale(env.NEXT_PUBLIC_SITE_URL)) {
      return {
        type: "aucun",
        raison: "EMAIL_TRANSPORT=journal est réservé aux tests (site local) : retirez cette variable en production pour envoyer les emails",
      };
    }
    return { type: "journal", expediteur: env.EMAIL_EXPEDITEUR?.trim() || EXPEDITEUR_JOURNAL };
  }
  if (demande !== "" && demande !== "resend") {
    return { type: "aucun", raison: `EMAIL_TRANSPORT inconnu (« ${demande} ») : valeurs possibles resend ou journal` };
  }
  const cle = env.RESEND_API_KEY?.trim();
  const expediteur = env.EMAIL_EXPEDITEUR?.trim();
  if (!cle || !expediteur) return { type: "aucun", raison: "Envoi d'emails non configuré" };
  return { type: "resend", cle, expediteur };
}

/** « Nom de l'entreprise <adresse du domaine vérifié> » : l'adresse reste celle de l'expéditeur configuré. */
export function formaterExpediteur(expediteur: string, nom?: string): string {
  // Raison sociale saisie par l'utilisateur : ni chevrons, guillemets, virgules ou points-virgules (séparateurs
  // d'adresses : « Dupont, x@y.fr » ajouterait un expéditeur), ni caractères de contrôle (en-têtes).
  const propre = (nom ?? "").replace(/[\u0000-\u001f\u007f<>"\\,;]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  if (!propre) return expediteur;
  return `${propre} <${expediteur.replace(/^.*<|>.*$/g, "")}>`;
}
