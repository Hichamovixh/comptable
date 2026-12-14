/**
 * Adresse publique du site (liens envoyés aux clients, confirmation d'email, redirections).
 * En production, elle vient OBLIGATOIREMENT de NEXT_PUBLIC_SITE_URL : les en-têtes Host /
 * X-Forwarded-Host sont fournis par le visiteur et permettraient d'envoyer des liens
 * (confirmation, réinitialisation, partage) pointant vers un domaine tiers.
 * Hors production, repli sur les en-têtes de la requête (développement local).
 */
export function adresseSite(
  configuree: string | undefined,
  production: boolean,
  entetes?: { hote: string | null; proto: string | null },
): string {
  const valeur = configuree?.trim();
  if (valeur) {
    let url: URL;
    try {
      url = new URL(valeur);
    } catch {
      throw new Error(`NEXT_PUBLIC_SITE_URL invalide (« ${valeur} ») : adresse complète attendue, ex. https://app.mondomaine.fr`);
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("NEXT_PUBLIC_SITE_URL : http(s) attendu");
    return `${url.origin}${url.pathname}`.replace(/\/+$/, "");
  }
  if (production) {
    throw new Error("NEXT_PUBLIC_SITE_URL manquante : obligatoire en production (adresse publique du site, voir docs/MISE-EN-LIGNE.md)");
  }
  const hote = entetes?.hote || "localhost:3000";
  const proto = entetes?.proto || (hote.startsWith("localhost") || hote.startsWith("127.0.0.1") ? "http" : "https");
  return `${proto}://${hote}`;
}
