/** Import CSV du catalogue de prestations : colonnes attendues, contrôles, dédoublonnage (module pur). */
import { erreurFormule, formuleTableur, lireNombre, valeur, type ChampImport, type Correspondance, type LigneAnalysee } from "./csv";

export const TAUX_AUTORISES = [0, 2.1, 5.5, 10, 20] as const;
export const PRIX_MAX = 10_000_000;

export const CHAMPS_CATALOGUE: ChampImport[] = [
  {
    cle: "designation",
    libelle: "Désignation",
    obligatoire: true,
    synonymes: ["designation", "libelle", "prestation", "article", "produit", "description", "intitule", "nom", "service", "label"],
  },
  {
    cle: "prix_unitaire_ht",
    libelle: "Prix unitaire HT",
    obligatoire: true,
    synonymes: ["prix unitaire ht", "prix ht", "pu ht", "prix unitaire", "tarif ht", "prix", "tarif", "pu", "montant ht", "price"],
  },
  { cle: "unite", libelle: "Unité", synonymes: ["unite", "unit", "u", "unite de mesure"] },
  {
    cle: "taux_tva",
    libelle: "Taux de TVA (%)",
    aide: "0, 2,1, 5,5, 10 ou 20 (« 20 % » et « 0,2 » sont acceptés). Vide : 20 %.",
    synonymes: ["taux tva", "tva", "taux de tva", "taux", "vat", "tva %"],
  },
];

export type ArticleImporte = { designation: string; unite: string; prix_unitaire_ht: number; taux_tva: number };

/** Clé d'unicité d'une prestation : identique à la base (left(lower(trim(designation)), 200)). */
export function cleArticle(designation: string): string {
  return designation.trim().toLowerCase().slice(0, 200);
}

/** « 20 », « 20 % », « 5,5 », « 0,2 » (fraction) → taux en % ; null si illisible. */
export function lireTaux(brut: string): number | null {
  const s = brut.replace(/[%\s  ]/g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const t = Number(s);
  // Fraction (0,2 ; 0,055 ; 0,021) : export Excel d'une cellule au format pourcentage
  if (t > 0 && t < 1) return Math.round(t * 1000) / 10;
  return Math.round(t * 10) / 10;
}

/**
 * Analyse chaque ligne. En franchise en base de TVA, le taux est forcé à 0 % (comme dans le formulaire).
 * `existants` : clés (cleArticle) des prestations déjà au catalogue.
 */
export function analyserArticles(
  lignes: string[][],
  correspondance: Correspondance,
  existants: string[],
  franchise: boolean,
): LigneAnalysee<ArticleImporte>[] {
  const deja = new Set(existants);
  const vus = new Map<string, number>();
  return lignes.map((brute, i) => {
    const erreurs: string[] = [];
    const avertissements: string[] = [];
    const v = (cle: string) => valeur(brute, correspondance, cle);

    let designation = v("designation").replace(/\s+/g, " ");
    if (!designation) erreurs.push("Désignation vide");
    if (designation.length > 500) {
      designation = designation.slice(0, 500);
      avertissements.push("Désignation tronquée à 500 caractères");
    }

    const prixBrut = v("prix_unitaire_ht");
    const prix = lireNombre(prixBrut);
    if (!prixBrut) erreurs.push("Prix HT manquant");
    else if (prix === null) erreurs.push(`Prix illisible « ${prixBrut} »`);
    else if (prix < 0) erreurs.push("Prix négatif : saisissez les remises directement sur les factures");
    else if (prix > PRIX_MAX) erreurs.push("Prix supérieur à 10 000 000 €");

    const tauxBrut = v("taux_tva");
    let taux = franchise ? 0 : 20;
    if (tauxBrut) {
      const t = lireTaux(tauxBrut);
      if (t === null || !(TAUX_AUTORISES as readonly number[]).includes(t)) {
        erreurs.push(`Taux de TVA non autorisé « ${tauxBrut} » : 0, 2,1, 5,5, 10 ou 20`);
      } else if (franchise && t !== 0) {
        avertissements.push("Franchise en base de TVA : taux ramené à 0 %");
      } else taux = t;
    } else if (!franchise && (correspondance.taux_tva ?? -1) >= 0) {
      avertissements.push("Taux de TVA absent : 20 % retenu");
    }

    let unite = v("unite");
    if (unite.length > 20) {
      unite = unite.slice(0, 20);
      avertissements.push("Unité tronquée à 20 caractères");
    }

    if (formuleTableur(designation)) erreurs.push(erreurFormule("Désignation", designation));
    if (formuleTableur(unite)) erreurs.push(erreurFormule("Unité", unite));

    const resultat: LigneAnalysee<ArticleImporte> = {
      ligne: i + 2,
      valeurs: { designation, unite, prix_unitaire_ht: prix ?? 0, taux_tva: taux },
      erreurs,
      avertissements,
    };
    if (erreurs.length > 0) return resultat;
    const cle = cleArticle(designation);
    const premiere = vus.get(cle);
    if (premiere !== undefined) {
      resultat.doublonFichier = premiere;
      return resultat;
    }
    vus.set(cle, i + 2);
    if (deja.has(cle)) resultat.doublonExistant = designation;
    return resultat;
  });
}
