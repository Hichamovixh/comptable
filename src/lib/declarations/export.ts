import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { aujourdhui } from "../format";
import type { Entreprise } from "../types";
import { chargerLiasse, chargerTva, exerciceDecale, lireParamsTva } from "./chargement";
import { correspondance, FORMULAIRES } from "./correspondance";
import type { Acompte, Exercice } from "./is";
import type { Declaration } from "./types";

export type Export = { titre: string; nomFichier: string; declarations: Declaration[] };

/** Relevés d'acomptes (2571) sous forme de déclaration (une ligne par échéance). */
export function declarationAcomptes(ex: Exercice, acomptes: Acompte[], dispense: string | null): Declaration {
  const corr = correspondance(Number(ex.fin.slice(0, 4)));
  return {
    formulaire: "2571",
    cerfa: FORMULAIRES["2571"].cerfa,
    titre: FORMULAIRES["2571"].titre,
    millesime: corr.millesime,
    correspondanceExacte: corr.exacte,
    periode: { debut: ex.debut, fin: ex.fin, libelle: `Exercice du ${ex.debut} au ${ex.fin}` },
    cadres: [
      {
        titre: "Acomptes de l'exercice",
        lignes: acomptes.map((a) => ({ cle: `acompte_${a.numero}`, ligne: `n° ${a.numero}`, case: null, libelle: `Échéance du ${a.date} — ${a.base}`, base: null, montant: a.montant, sources: [] })),
      },
    ],
    controles: dispense ? [{ niveau: "info", message: dispense }] : [],
  };
}

function decalage(sp: Record<string, string | string[] | undefined>, min: number, max: number, defaut: number): number {
  const v = typeof sp.n === "string" && /^-?\d{1,2}$/.test(sp.n) ? Number(sp.n) : defaut;
  return Math.max(min, Math.min(max, v));
}

/** Déclarations demandées par les paramètres (type=tva|liasse|is), communes à l'impression et à l'export CSV. */
export async function construireExport(supabase: SupabaseClient, e: Entreprise, sp: Record<string, string | string[] | undefined>): Promise<Export | null> {
  const jour = aujourdhui();
  if (sp.type === "tva") {
    const p = lireParamsTva(sp, e, jour);
    if (!p) return null;
    const fin = typeof sp.fin === "string" ? sp.fin : p.periode.fin;
    if (fin !== p.periode.fin) return null;
    const { declaration } = await chargerTva(supabase, e, p);
    return { titre: `Déclaration de TVA ${p.formulaire} — ${p.periode.libelle}`, nomFichier: `${e.siren}-${p.formulaire}-${p.periode.debut}-${p.periode.fin}.csv`, declarations: [declaration] };
  }
  if (sp.type === "liasse" || sp.type === "is") {
    const courant = exerciceDecale(e, 0, jour);
    const n = decalage(sp, -20, sp.type === "is" ? 1 : 0, sp.type === "is" || courant.fin < jour ? 0 : -1);
    const ex = exerciceDecale(e, n, jour);
    const c = await chargerLiasse(supabase, e, ex);
    if (sp.type === "is") {
      return { titre: `Acomptes et solde d'IS — exercice clos le ${ex.fin}`, nomFichier: `${e.siren}-IS-${ex.fin}.csv`, declarations: [declarationAcomptes(ex, c.acomptes, c.dispense), c.liasse.recap] };
    }
    const l = c.liasse;
    return {
      titre: `Liasse 2033 et 2065 — exercice clos le ${ex.fin}`,
      nomFichier: `${e.siren}-liasse-2033-${ex.fin}.csv`,
      // Contrôles de la liasse (équilibre, cohérences) joints au bilan
      declarations: [{ ...l.a, controles: l.controles }, l.b, l.c, l.d, ...(e.regime_fiscal === "is" ? [l.recap] : [])],
    };
  }
  return null;
}
