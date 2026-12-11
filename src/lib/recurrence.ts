/** Calendrier des factures récurrentes (miroir de la fonction SQL date_suivante). Module pur. */
export type Frequence = "mensuel" | "trimestriel" | "annuel";

const MOIS: Record<Frequence, number> = { mensuel: 1, trimestriel: 3, annuel: 12 };

export function dateSuivante(date: string, frequence: Frequence, jour: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + MOIS[frequence], jour)).toISOString().slice(0, 10);
}

/** Dates d'émission prévues entre deux dates incluses (au plus 60). */
export function occurrences(prochaine: string, frequence: Frequence, jour: number, jusquau: string, fin?: string | null): string[] {
  const res: string[] = [];
  let d = prochaine;
  while (d <= jusquau && (!fin || d <= fin) && res.length < 60) {
    res.push(d);
    d = dateSuivante(d, frequence, jour);
  }
  return res;
}
