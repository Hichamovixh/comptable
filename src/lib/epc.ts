/**
 * QR code de virement SEPA (norme EPC069-12, « GiroCode ») : l'application bancaire du payeur
 * pré-remplit bénéficiaire, IBAN, montant et référence. Module pur.
 */

/** Contrôle d'un IBAN (longueur et clé ISO 13616 modulo 97). */
export function ibanValide(brut: string): boolean {
  const iban = brut.replace(/\s/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const reorganise = iban.slice(4) + iban.slice(0, 4);
  let reste = 0;
  for (const c of reorganise) {
    const v = /\d/.test(c) ? c : String(c.charCodeAt(0) - 55);
    for (const ch of v) reste = (reste * 10 + Number(ch)) % 97;
  }
  return reste === 1;
}

/** Caractères autorisés par la norme (jeu Latin restreint) ; le reste est translittéré. */
function texteEpc(s: string, max: number): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9 /?:().,'+-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export type DonneesVirement = { beneficiaire: string; iban: string; bic?: string; montant: number; reference: string };

/** Contenu du QR code, ou null si les données ne permettent pas un virement SEPA valide. */
export function contenuEpc(d: DonneesVirement): string | null {
  const iban = d.iban.replace(/\s/g, "").toUpperCase();
  if (!ibanValide(iban)) return null;
  if (!(d.montant >= 0.01 && d.montant <= 999_999_999.99)) return null;
  const nom = texteEpc(d.beneficiaire, 70);
  if (!nom) return null;
  const bic = (d.bic ?? "").replace(/\s/g, "").toUpperCase();
  return [
    "BCD",
    "002",
    "1",
    "SCT",
    /^[A-Z0-9]{8}([A-Z0-9]{3})?$/.test(bic) ? bic : "",
    nom,
    iban,
    `EUR${d.montant.toFixed(2)}`,
    "",
    "",
    texteEpc(d.reference, 140),
  ].join("\n");
}
