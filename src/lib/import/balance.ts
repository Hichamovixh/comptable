/**
 * Reprise d'un exercice précédent : lecture d'une balance N-1 (compte / débit / crédit, ou solde signé),
 * normalisation des numéros de compte et contrôle d'équilibre (module pur).
 * Le contrôle définitif et la création des écritures sont faits en base (importer_balance_ouverture).
 */
import { lireNombre, valeur, type ChampImport, type Correspondance, type LigneAnalysee } from "./csv";

export const CHAMPS_BALANCE: ChampImport[] = [
  { cle: "compte", libelle: "N° de compte", obligatoire: true, synonymes: ["compte", "numero compte", "numero de compte", "n compte", "compte general", "comptenum", "account", "num compte"] },
  { cle: "libelle", libelle: "Libellé", synonymes: ["libelle", "intitule", "libelle compte", "intitule compte", "comptelib", "designation", "label"] },
  {
    cle: "debit",
    libelle: "Débit (solde débiteur)",
    aide: "Solde débiteur de clôture. Si le fichier n'a qu'une colonne « Solde », reliez plutôt celle-ci.",
    synonymes: ["solde debiteur", "solde debit", "debit", "total debit", "debit cloture", "debits"],
  },
  {
    cle: "credit",
    libelle: "Crédit (solde créditeur)",
    synonymes: ["solde crediteur", "solde credit", "credit", "total credit", "credit cloture", "credits"],
  },
  { cle: "solde", libelle: "Solde signé (+ débiteur, − créditeur)", synonymes: ["solde", "solde final", "solde cloture", "balance", "solde n 1"] },
];

export type LigneBalance = { compte: string; libelle: string; debit: number; credit: number };

export type CompteNormalise = { compte?: string; note?: string; erreur?: string; ignorer?: boolean };

/**
 * Numéro de compte de l'autre logiciel → compte à 6 chiffres du plan comptable :
 * « 512 » → 512000, « 41100000 » → 411000, « 51210001 » → 512100 (regroupé), « 411DUPONT » → 411000 (auxiliaire regroupé).
 * Les lignes de total (« Total classe 4 ») sont ignorées.
 */
export function normaliserCompte(brut: string, libelle = ""): CompteNormalise {
  const s = brut.trim().replace(/[\s. -]/g, "").toUpperCase();
  if (!s || /TOTAL|CLASSE/.test(s) || (/^\D/.test(s) && /total/i.test(libelle))) return { ignorer: true };
  let compte: string;
  let note: string | undefined;
  if (/^\d+$/.test(s)) {
    if (s.length < 3) return /total|classe/i.test(libelle) ? { ignorer: true } : { erreur: `Compte « ${brut} » trop court : 3 chiffres au moins (ex. 512)` };
    if (s.length <= 6) compte = s.padEnd(6, "0");
    else {
      compte = s.slice(0, 6);
      if (!/^0+$/.test(s.slice(6))) note = `Compte ${s} regroupé sur ${compte}`;
    }
  } else {
    const prefixe = s.match(/^(\d{3,6})[A-Z]/);
    if (!prefixe) {
      return { erreur: `Compte « ${brut} » non reconnu : utilisez le compte général (411000 clients, 401000 fournisseurs…)` };
    }
    compte = prefixe[1].padEnd(6, "0");
    note = `Compte auxiliaire ${s} regroupé sur ${compte}`;
  }
  if (/^[089]/.test(compte)) return { erreur: `Compte ${compte} : seules les classes 1 à 7 sont reprises` };
  return { compte, note };
}

/** Colonnes de montants reliées : Débit et/ou Crédit, ou Solde signé. Message d'erreur sinon. */
export function verifierCorrespondanceBalance(c: Correspondance): string | null {
  const dc = (c.debit ?? -1) >= 0 || (c.credit ?? -1) >= 0;
  const solde = (c.solde ?? -1) >= 0;
  if (!dc && !solde) return "Reliez les colonnes Débit et Crédit, ou la colonne Solde";
  if (dc && solde) return "Reliez soit Débit / Crédit, soit Solde, mais pas les deux";
  return null;
}

/** Montant d'une cellule : vide → 0. */
function montant(brut: string): number | null {
  if (!brut.trim()) return 0;
  return lireNombre(brut);
}

export function analyserBalance(lignes: string[][], correspondance: Correspondance): LigneAnalysee<LigneBalance | null>[] {
  const parSolde = (correspondance.solde ?? -1) >= 0;
  return lignes.map((brute, i) => {
    const erreurs: string[] = [];
    const avertissements: string[] = [];
    const v = (cle: string) => valeur(brute, correspondance, cle);
    const libelle = v("libelle").slice(0, 200);
    const n = normaliserCompte(v("compte"), libelle);
    if (n.ignorer) return { ligne: i + 2, valeurs: null, erreurs, avertissements: ["Ligne de total ou sans compte : ignorée"] };
    if (n.erreur) erreurs.push(n.erreur);
    if (n.note) avertissements.push(n.note);

    let debit = 0;
    let credit = 0;
    if (parSolde) {
      const s = montant(v("solde"));
      if (s === null) erreurs.push(`Solde illisible « ${v("solde")} »`);
      else if (s >= 0) debit = s;
      else credit = -s;
    } else {
      const d = montant(v("debit"));
      const c = montant(v("credit"));
      if (d === null) erreurs.push(`Débit illisible « ${v("debit")} »`);
      if (c === null) erreurs.push(`Crédit illisible « ${v("credit")} »`);
      debit = d ?? 0;
      credit = c ?? 0;
      // Montant négatif : il passe dans l'autre colonne
      if (debit < 0) {
        credit += -debit;
        debit = 0;
        avertissements.push("Débit négatif reporté au crédit");
      }
      if (credit < 0) {
        debit += -credit;
        credit = 0;
        avertissements.push("Crédit négatif reporté au débit");
      }
    }
    if (debit > 1e11 || credit > 1e11) erreurs.push("Montant trop élevé");
    if (n.compte && /^[67]/.test(n.compte)) avertissements.push("Compte de charges ou de produits : regroupé dans le résultat de l'exercice précédent (120000 / 129000)");
    return {
      ligne: i + 2,
      valeurs: n.compte ? { compte: n.compte, libelle, debit: Math.round(debit * 100) / 100, credit: Math.round(credit * 100) / 100 } : null,
      erreurs,
      avertissements,
    };
  });
}

export type SyntheseBalance = {
  totalDebit: number;
  totalCredit: number;
  ecart: number;
  /** Soldes nets par compte, tels qu'ils seront repris (classes 6 et 7 regroupées en 120000 / 129000). */
  comptes: { compte: string; debit: number; credit: number }[];
  /** Résultat de l'exercice précédent (classes 6 et 7) : positif = bénéfice. */
  resultat: number;
  lignesEnErreur: number;
};

const cents = (n: number) => Math.round(n * 100);

/** Totaux, équilibre et soldes repris, calculés en centimes (pas d'erreur d'arrondi). Même règle que la base. */
export function synthetiserBalance(analyse: LigneAnalysee<LigneBalance | null>[]): SyntheseBalance {
  let d = 0;
  let c = 0;
  let resultatCents = 0;
  const nets = new Map<string, number>();
  for (const l of analyse) {
    if (l.erreurs.length > 0 || !l.valeurs) continue;
    const ld = cents(l.valeurs.debit);
    const lc = cents(l.valeurs.credit);
    d += ld;
    c += lc;
    if (/^[67]/.test(l.valeurs.compte)) resultatCents += lc - ld;
    else nets.set(l.valeurs.compte, (nets.get(l.valeurs.compte) ?? 0) + ld - lc);
  }
  if (resultatCents > 0) nets.set("120000", (nets.get("120000") ?? 0) - resultatCents);
  else if (resultatCents < 0) nets.set("129000", (nets.get("129000") ?? 0) - resultatCents);
  const comptes = [...nets.entries()]
    .filter(([, n]) => n !== 0)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([compte, n]) => ({ compte, debit: n > 0 ? n / 100 : 0, credit: n < 0 ? -n / 100 : 0 }));
  return {
    totalDebit: d / 100,
    totalCredit: c / 100,
    ecart: (d - c) / 100,
    comptes,
    resultat: resultatCents / 100,
    lignesEnErreur: analyse.filter((l) => l.erreurs.length > 0).length,
  };
}
