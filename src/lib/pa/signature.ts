/**
 * Signature des webhooks de la plateforme agréée : HMAC-SHA256 du message « horodatage.corps »,
 * comparé en temps constant, horodatage borné (anti-rejeu). Module pur.
 *
 * Schéma par défaut (simulateur, et partenaire tant que partenaire.ts ne dit pas autre chose) :
 *   en-tête d'horodatage : secondes Unix ;
 *   en-tête de signature : « sha256=<hex> » (plusieurs valeurs séparées par des virgules acceptées,
 *   pour la rotation du secret côté plateforme).
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { ErreurPA } from "./types";

export const TOLERANCE_SECONDES = 300;

export function signerCorps(secret: string, horodatage: number, corps: string): string {
  return createHmac("sha256", secret).update(`${horodatage}.${corps}`, "utf8").digest("hex");
}

function egaliteConstante(a: string, b: string): boolean {
  const ba = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  // Longueurs différentes : on compare quand même un tampon de même taille pour ne rien révéler
  if (ba.length !== bb.length) {
    timingSafeEqual(ba, ba);
    return false;
  }
  return timingSafeEqual(ba, bb);
}

export type EntreeVerification = {
  secret: string;
  corps: string;
  horodatage: string | null;
  signature: string | null;
  maintenant: Date;
  tolerance?: number;
};

/** Lève ErreurPA (nature « signature ») si la signature ou l'horodatage est invalide. */
export function verifierSignature({ secret, corps, horodatage, signature, maintenant, tolerance = TOLERANCE_SECONDES }: EntreeVerification): void {
  if (!secret) throw new ErreurPA("Secret de webhook non configuré", "configuration", true);
  if (!horodatage || !signature) throw new ErreurPA("Signature absente", "signature", true);
  if (!/^\d{1,12}$/.test(horodatage.trim())) throw new ErreurPA("Horodatage invalide", "signature", true);
  const t = Number(horodatage.trim());
  const ecart = Math.abs(Math.floor(maintenant.getTime() / 1000) - t);
  if (ecart > tolerance) throw new ErreurPA("Horodatage hors délai (rejeu refusé)", "signature", true);
  const attendue = signerCorps(secret, t, corps);
  const candidates = signature
    .split(",")
    .map((s) => s.trim().replace(/^(sha256|v1)=/i, "").toLowerCase())
    .filter((s) => /^[0-9a-f]{64}$/.test(s))
    .slice(0, 5);
  let valide = false;
  for (const c of candidates) {
    // Toutes les candidates sont comparées (pas de sortie anticipée)
    if (egaliteConstante(c, attendue)) valide = true;
  }
  if (!valide) throw new ErreurPA("Signature invalide", "signature", true);
}

/** En-têtes signés pour un corps donné (simulateur, tests, outils de démonstration). */
export function entetesSignes(secret: string, corps: string, maintenant: Date, noms = { horodatage: "x-pa-horodatage", signature: "x-pa-signature" }): Record<string, string> {
  const t = Math.floor(maintenant.getTime() / 1000);
  return { [noms.horodatage]: String(t), [noms.signature]: `sha256=${signerCorps(secret, t, corps)}` };
}
