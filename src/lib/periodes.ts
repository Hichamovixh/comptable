import type { Entreprise } from "./types";

export type Periode = { debut: string; fin: string; libelle: string };

const re = /^\d{4}-\d{2}-\d{2}$/;

/** Exercice courant de l'entreprise (décalé d'un an si on l'a dépassé). */
export function exerciceCourant(e: Entreprise, jour = new Date().toISOString().slice(0, 10)): Periode {
  let debut = e.debut_exercice;
  let fin = e.fin_exercice;
  while (jour > fin) {
    debut = decalerAn(debut, 1);
    fin = decalerAn(fin, 1);
  }
  return { debut, fin, libelle: `Exercice ${debut.slice(0, 4)}${fin.slice(0, 4) !== debut.slice(0, 4) ? `-${fin.slice(2, 4)}` : ""}` };
}

function decalerAn(d: string, n: number): string {
  return `${Number(d.slice(0, 4)) + n}${d.slice(4)}`;
}

export function lirePeriode(sp: Record<string, string | string[] | undefined>, defaut: Periode): Periode {
  const debut = typeof sp.debut === "string" && re.test(sp.debut) ? sp.debut : defaut.debut;
  const fin = typeof sp.fin === "string" && re.test(sp.fin) ? sp.fin : defaut.fin;
  return fin >= debut ? { debut, fin, libelle: `Du ${debut} au ${fin}` } : defaut;
}

function finDeMois(annee: number, mois: number): string {
  return new Date(Date.UTC(annee, mois, 0)).toISOString().slice(0, 10);
}

export function mois(annee: number, m: number): Periode {
  return { debut: `${annee}-${String(m).padStart(2, "0")}-01`, fin: finDeMois(annee, m), libelle: `${String(m).padStart(2, "0")}/${annee}` };
}

export function trimestre(annee: number, t: number): Periode {
  const m1 = (t - 1) * 3 + 1;
  return { debut: `${annee}-${String(m1).padStart(2, "0")}-01`, fin: finDeMois(annee, m1 + 2), libelle: `T${t} ${annee}` };
}

export type Echeance = { date: string; libelle: string };

/** Principales échéances (indicatives) selon le régime ; à confirmer dans l'espace professionnel impots.gouv. */
export function prochainesEcheances(e: Entreprise, jour = new Date().toISOString().slice(0, 10)): Echeance[] {
  const a = Number(jour.slice(0, 4));
  const liste: Echeance[] = [];
  for (const an of [a, a + 1]) {
    if (e.regime_tva === "reel_normal") {
      for (let m = 1; m <= 12; m++) liste.push({ date: `${an}-${String(m).padStart(2, "0")}-19`, libelle: `TVA CA3 de ${String(m === 1 ? 12 : m - 1).padStart(2, "0")}/${m === 1 ? an - 1 : an} (date selon SIREN, 15-24)` });
    }
    if (e.regime_tva === "reel_simplifie") {
      liste.push({ date: `${an}-05-05`, libelle: `TVA CA12 ${an - 1} (2e jour ouvré après le 1er mai)` });
      liste.push({ date: `${an}-07-24`, libelle: "Acompte TVA n°1 (55 % de la TVA N-1)" });
      liste.push({ date: `${an}-12-24`, libelle: "Acompte TVA n°2 (40 % de la TVA N-1)" });
    }
    if (e.regime_fiscal === "is") {
      for (const m of ["03", "06", "09", "12"]) liste.push({ date: `${an}-${m}-15`, libelle: "Acompte d'IS (si IS N-1 > 3 000 €)" });
      liste.push({ date: `${an}-05-20`, libelle: `Liasse fiscale 2065 + solde IS (exercice clos fin ${an - 1})` });
    } else {
      liste.push({ date: `${an}-05-20`, libelle: `Déclaration de résultats 2031/2035 (exercice ${an - 1})` });
    }
    liste.push({ date: `${an}-06-30`, libelle: "Approbation des comptes (AGO, 6 mois après clôture)" });
    liste.push({ date: `${an}-07-31`, libelle: "Dépôt des comptes annuels au greffe" });
    liste.push({ date: `${an}-12-15`, libelle: "CFE (cotisation foncière des entreprises)" });
  }
  return liste.filter((x) => x.date >= jour).sort((x, y) => x.date.localeCompare(y.date)).slice(0, 6);
}
