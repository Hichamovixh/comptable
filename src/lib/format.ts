const fmtEur = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const fmtDate = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC" });

export function eur(n: number | string | null | undefined): string {
  return fmtEur.format(Number(n ?? 0));
}

export function dateFr(d: string | null | undefined): string {
  if (!d) return "—";
  return fmtDate.format(new Date(`${d.slice(0, 10)}T00:00:00Z`));
}

export function aujourdhui(): string {
  return new Date().toISOString().slice(0, 10);
}

export function ajouterJours(d: string, jours: number): string {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + jours);
  return x.toISOString().slice(0, 10);
}

export function arrondi2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export const LIBELLE_STATUT_DEVIS: Record<string, string> = {
  brouillon: "Brouillon",
  envoye: "Envoyé",
  accepte: "Accepté",
  refuse: "Refusé",
};
