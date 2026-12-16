const fmtEur = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const fmtDate = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC" });

export function eur(n: number | string | null | undefined): string {
  return fmtEur.format(Number(n ?? 0));
}

export function dateFr(d: string | null | undefined): string {
  if (!d) return "—";
  return fmtDate.format(new Date(`${d.slice(0, 10)}T00:00:00Z`));
}

/** Date ou période de prestation affichée : une date AAAA-MM-JJ saisie est mise au format JJ/MM/AAAA, un texte libre est gardé tel quel. */
export function prestationFr(saisie: string, dateEmission: string | null | undefined): string {
  const texte = saisie.trim();
  if (!texte) return dateFr(dateEmission);
  return /^\d{4}-\d{2}-\d{2}$/.test(texte) ? dateFr(texte) : texte;
}

const fmtJourParis = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });

/** Date du jour en France (AAAA-MM-JJ) : entre minuit et 1 h/2 h, la date UTC est encore celle de la veille. */
export function aujourdhui(maintenant = new Date()): string {
  return fmtJourParis.format(maintenant);
}

/** Jour (AAAA-MM-JJ, fuseau de Paris) d'un horodatage renvoyé par la base (timestamptz, ex. relance envoyée le). */
export function jourParis(horodatage: string): string {
  const d = new Date(horodatage);
  return Number.isNaN(d.getTime()) ? horodatage.slice(0, 10) : aujourdhui(d);
}

export function ajouterJours(d: string, jours: number): string {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + jours);
  return x.toISOString().slice(0, 10);
}

/**
 * Arrondi au centime « au plus proche, demi loin de zéro », comme round(x, 2) de PostgreSQL
 * (source de vérité des totaux) : symétrique pour les montants négatifs (remises, avoirs),
 * insensible aux erreurs de représentation binaire (1,005 → 1,01), sans « -0 ».
 */
export function arrondi2(n: number): number {
  const centimes = Math.round(Number((Math.abs(n) * 100).toPrecision(15)));
  const r = (Math.sign(n) * centimes) / 100;
  return r === 0 ? 0 : r;
}

export const LIBELLE_STATUT_DEVIS: Record<string, string> = {
  brouillon: "Brouillon",
  envoye: "Envoyé",
  accepte: "Accepté",
  refuse: "Refusé",
};
