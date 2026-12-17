/**
 * Périodes de l'e-reporting (décade, mois, bimestre, trimestre), en dates civiles AAAA-MM-JJ.
 * Module pur.
 */
import { DELAI_TRANSMISSION_JOURS, type Frequence } from "./regles";

export type PeriodeER = { debut: string; fin: string; frequence: Frequence; libelle: string };

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const RE_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function iso(annee: number, mois: number, jour: number): string {
  return new Date(Date.UTC(annee, mois - 1, jour)).toISOString().slice(0, 10);
}

function dernierJour(annee: number, mois: number): number {
  return new Date(Date.UTC(annee, mois, 0)).getUTCDate();
}

export function dateValide(d: string): boolean {
  const m = RE_DATE.exec(d);
  return Boolean(m) && iso(Number(m![1]), Number(m![2]), Number(m![3])) === d;
}

export function ajouterJoursER(d: string, jours: number): string {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + jours);
  return x.toISOString().slice(0, 10);
}

function libelle(debut: string, fin: string, frequence: Frequence): string {
  const [a, m, j] = debut.split("-").map(Number);
  const mf = Number(fin.slice(5, 7));
  switch (frequence) {
    case "decade":
      return `${j === 1 ? "1re" : j === 11 ? "2e" : "3e"} décade ${/^[aeiou]/.test(MOIS[m - 1]) ? "d'" : "de "}${MOIS[m - 1]} ${a}`;
    case "mensuelle":
      return `${MOIS[m - 1]} ${a}`;
    case "bimestrielle":
      return `${MOIS[m - 1]}-${MOIS[mf - 1]} ${a}`;
    case "trimestrielle":
      return `${Math.floor((m - 1) / 3) + 1}${m === 1 ? "er" : "e"} trimestre ${a}`;
  }
}

/** Période de la fréquence donnée qui contient le jour. */
export function periodeContenant(jour: string, frequence: Frequence): PeriodeER {
  if (!dateValide(jour)) throw new Error(`Date invalide : ${jour}`);
  const [a, m, j] = jour.split("-").map(Number);
  let debut: string;
  let fin: string;
  switch (frequence) {
    case "decade": {
      const d = j <= 10 ? 1 : j <= 20 ? 11 : 21;
      debut = iso(a, m, d);
      fin = iso(a, m, d === 21 ? dernierJour(a, m) : d + 9);
      break;
    }
    case "mensuelle":
      debut = iso(a, m, 1);
      fin = iso(a, m, dernierJour(a, m));
      break;
    case "bimestrielle": {
      const m1 = m - ((m - 1) % 2);
      debut = iso(a, m1, 1);
      fin = iso(a, m1 + 1, dernierJour(a, m1 + 1));
      break;
    }
    case "trimestrielle": {
      const m1 = m - ((m - 1) % 3);
      debut = iso(a, m1, 1);
      fin = iso(a, m1 + 2, dernierJour(a, m1 + 2));
      break;
    }
  }
  return { debut, fin, frequence, libelle: libelle(debut, fin, frequence) };
}

export function periodeSuivante(p: PeriodeER): PeriodeER {
  return periodeContenant(ajouterJoursER(p.fin, 1), p.frequence);
}

/** Périodes qui recoupent l'intervalle [debut, fin] (au plus `max`, de la plus ancienne à la plus récente). */
export function periodesEntre(debut: string, fin: string, frequence: Frequence, max = 400): PeriodeER[] {
  if (!dateValide(debut) || !dateValide(fin) || fin < debut) return [];
  const res: PeriodeER[] = [];
  let p = periodeContenant(debut, frequence);
  while (p.debut <= fin && res.length < max) {
    res.push(p);
    p = periodeSuivante(p);
  }
  return res;
}

/** Périodes terminées avant `aujourdhui`, à partir de celle qui contient `depuis`. */
export function periodesEchues(depuis: string, aujourdhui: string, frequence: Frequence): PeriodeER[] {
  if (!dateValide(depuis) || !dateValide(aujourdhui) || depuis >= aujourdhui) return [];
  return periodesEntre(depuis, ajouterJoursER(aujourdhui, -1), frequence).filter((p) => p.fin < aujourdhui);
}

/** Date limite indicative de transmission (hypothèse paramétrable dans regles.ts). */
export function dateLimite(p: Pick<PeriodeER, "fin">): string {
  return ajouterJoursER(p.fin, DELAI_TRANSMISSION_JOURS);
}

/** Période identifiée par son début et sa fréquence (paramètres d'URL ou de formulaire), ou null. */
export function lirePeriodeER(debut: string, frequence: Frequence): PeriodeER | null {
  if (!dateValide(debut)) return null;
  const p = periodeContenant(debut, frequence);
  return p.debut === debut ? p : null;
}
