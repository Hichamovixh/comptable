import { arrondi2 } from "./format";
import { TAUX_TVA, type Ligne, type TauxTva, type Ventilation } from "./types";

/** Même règle d'arrondi que la fonction SQL calculer_totaux (source de vérité). */
export function calculerTotaux(lignes: Ligne[]) {
  const parTaux = new Map<number, number>();
  for (const l of lignes) {
    const ht = arrondi2(Number(l.quantite) * Number(l.prix_unitaire_ht));
    parTaux.set(l.taux_tva, arrondi2((parTaux.get(l.taux_tva) ?? 0) + ht));
  }
  const ventilation: Ventilation[] = [...parTaux.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([taux, base_ht]) => ({ taux, base_ht, tva: arrondi2((base_ht * taux) / 100) }));
  const total_ht = arrondi2(ventilation.reduce((s, v) => s + v.base_ht, 0));
  const total_tva = arrondi2(ventilation.reduce((s, v) => s + v.tva, 0));
  return { ventilation, total_ht, total_tva, total_ttc: arrondi2(total_ht + total_tva) };
}

/** Valide et normalise le JSON des lignes envoyé par le formulaire. */
export function parserLignes(brut: FormDataEntryValue | null): Ligne[] {
  if (typeof brut !== "string" || brut.trim() === "") throw new Error("Aucune ligne");
  let data: unknown;
  try {
    data = JSON.parse(brut);
  } catch {
    throw new Error("Lignes illisibles");
  }
  if (!Array.isArray(data)) throw new Error("Lignes illisibles");
  const lignes = data.map((x, i): Ligne => {
    const o = (x ?? {}) as Record<string, unknown>;
    const designation = String(o.designation ?? "").trim();
    const quantite = Number(o.quantite);
    const prix = Number(o.prix_unitaire_ht);
    const taux = Number(o.taux_tva);
    if (!designation) throw new Error(`Ligne ${i + 1} : désignation vide`);
    if (!Number.isFinite(quantite) || quantite === 0) throw new Error(`Ligne ${i + 1} : quantité invalide`);
    if (!Number.isFinite(prix)) throw new Error(`Ligne ${i + 1} : prix invalide`);
    if (!TAUX_TVA.includes(taux as TauxTva)) throw new Error(`Ligne ${i + 1} : taux de TVA invalide`);
    return {
      designation: designation.slice(0, 500),
      quantite,
      unite: String(o.unite ?? "").trim().slice(0, 20),
      prix_unitaire_ht: arrondi2(prix),
      taux_tva: taux as TauxTva,
    };
  });
  if (lignes.length === 0) throw new Error("Ajoutez au moins une ligne");
  return lignes;
}

/** IS PME : 15 % jusqu'à 42 500 €, 25 % au-delà (conditions art. 219 I-b CGI). */
export function estimerIS(resultat: number): number {
  if (resultat <= 0) return 0;
  const tranche1 = Math.min(resultat, 42500);
  return arrondi2(tranche1 * 0.15 + Math.max(0, resultat - 42500) * 0.25);
}
