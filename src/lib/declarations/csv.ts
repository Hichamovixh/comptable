/**
 * Export CSV d'une déclaration (séparateur « ; », décimales à la virgule, UTF-8 avec BOM pour Excel) :
 * une ligne par case puis une ligne par compte source. Module pur.
 */
import { AVERTISSEMENT_CASES } from "./correspondance";
import { arrondiEuro } from "./tva";
import type { Declaration } from "./types";

const COLONNES = ["Formulaire", "Cadre", "Ligne", "Case", "Libellé", "Base", "Montant", "Montant à déclarer (euros)", "Compte source", "Détail source", "Montant source", "Pièces"];

/** Champ CSV : guillemets doublés, neutralisation des formules (=, +, -, @ en tête). */
export function champCsv(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  let s = typeof v === "number" ? v.toFixed(2).replace(".", ",") : String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[;"\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export function declarationsVersCsv(declarations: Declaration[]): string {
  const lignes: string[] = [COLONNES.join(";")];
  for (const d of declarations) {
    for (const cadre of d.cadres) {
      for (const l of cadre.lignes) {
        lignes.push(
          [d.cerfa, cadre.titre, l.ligne, l.case ?? "", l.libelle, l.base, l.montant, String(arrondiEuro(l.montant)), "", "", null, ""].map(champCsv).join(";"),
        );
        for (const s of l.sources) {
          lignes.push(["", "", "", "", "", null, null, "", s.compte, s.libelle, s.montant, (s.pieces ?? []).join(" | ")].map(champCsv).join(";"));
        }
      }
    }
    for (const c of d.controles) lignes.push([d.cerfa, "Contrôle", "", "", `${c.niveau.toUpperCase()} : ${c.message}`, null, null, "", "", "", null, ""].map(champCsv).join(";"));
    lignes.push([d.cerfa, "Période", "", "", d.periode.libelle, null, null, "", "", "", null, ""].map(champCsv).join(";"));
  }
  lignes.push(["", "Avertissement", "", "", AVERTISSEMENT_CASES, null, null, "", "", "", null, ""].map(champCsv).join(";"));
  return `\uFEFF${lignes.join("\r\n")}\r\n`;
}
