import { eur } from "@/lib/format";
import { AVERTISSEMENT_CASES } from "@/lib/declarations/correspondance";
import { arrondiEuro } from "@/lib/declarations/tva";
import type { Controle, Declaration } from "@/lib/declarations/types";

const SYMBOLE: Record<Controle["niveau"], string> = { ok: "✓", info: "ℹ", alerte: "⚠", erreur: "✗" };
const COULEUR: Record<Controle["niveau"], string> = { ok: "text-succes", info: "text-discret", alerte: "text-orange-700", erreur: "text-danger" };

export function ListeControles({ controles }: { controles: Controle[] }) {
  if (controles.length === 0) return null;
  return (
    <ul className="space-y-1 text-sm" aria-label="Contrôles de cohérence">
      {controles.map((c, i) => (
        <li key={`${c.niveau}-${i}`} className={COULEUR[c.niveau]}>
          <span aria-hidden="true">{SYMBOLE[c.niveau]}</span>
          <span className="sr-only">{c.niveau === "ok" ? "Conforme" : c.niveau === "info" ? "Information" : c.niveau === "alerte" ? "Alerte" : "Erreur"} : </span>{" "}
          {c.message}
        </li>
      ))}
    </ul>
  );
}

/** Déclaration en tableaux : ligne, case, libellé, base, montant calculé, montant à déclarer, détail des sources. */
export function TableauDeclaration({ d, details = true }: { d: Declaration; details?: boolean }) {
  return (
    <section className="carte space-y-3 break-inside-avoid-page" aria-labelledby={`decl-${d.formulaire}`}>
      <div>
        <h2 id={`decl-${d.formulaire}`} className="font-medium">
          {d.cerfa} — {d.titre}
        </h2>
        <p className="text-xs text-discret">
          {d.periode.libelle} · correspondance des cases : millésime {d.millesime}
          {d.correspondanceExacte ? "" : " (dernier connu : à vérifier sur le nouveau formulaire)"}
        </p>
      </div>
      {d.cadres.map((cadre) => (
        <div key={cadre.titre} className="overflow-x-auto">
          <table className="tableau">
            <caption className="py-1 text-left text-sm font-medium">{cadre.titre}</caption>
            <thead>
              <tr>
                <th scope="col">Ligne</th>
                <th scope="col">Case</th>
                <th scope="col">Libellé</th>
                <th scope="col" className="num">Base</th>
                <th scope="col" className="num">Montant</th>
                <th scope="col" className="num">À déclarer (€)</th>
              </tr>
            </thead>
            <tbody>
              {cadre.lignes.map((l) => (
                <tr key={l.cle} className={l.total ? "font-semibold" : undefined}>
                  <td className="whitespace-nowrap">{l.ligne}</td>
                  <td className="whitespace-nowrap tabular-nums">{l.case ?? "—"}</td>
                  <td>
                    {l.libelle}
                    {l.saisi && <span className="ml-1 text-xs text-discret">(saisi)</span>}
                    {details && l.sources.length > 0 && (
                      <details className="mt-1 text-xs text-discret">
                        <summary className="cursor-pointer">Détail ({l.sources.length})</summary>
                        <ul className="mt-1 space-y-0.5">
                          {l.sources.map((s, i) => (
                            <li key={`${s.compte}-${i}`}>
                              <span className="tabular-nums">{s.compte}</span> — {s.libelle} : {eur(s.montant)}
                              {s.pieces && s.pieces.length > 0 && (
                                <span className="block pl-3">
                                  Pièces : {s.pieces.slice(0, 30).join(", ")}
                                  {s.pieces.length > 30 ? ` … (+${s.pieces.length - 30}, voir l'export CSV)` : ""}
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </td>
                  <td className="num">{l.base === null ? "" : eur(l.base)}</td>
                  <td className="num">{eur(l.montant)}</td>
                  <td className="num">{arrondiEuro(l.montant).toLocaleString("fr-FR")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      <ListeControles controles={d.controles} />
    </section>
  );
}

export function AvertissementCases() {
  return (
    <p className="rounded-md border border-orange-400 bg-orange-50 p-2 text-sm text-orange-800" role="note">
      {AVERTISSEMENT_CASES} L&apos;application prépare la déclaration ; le dépôt et le paiement se font dans votre espace professionnel impots.gouv.fr (ou par votre expert-comptable).
    </p>
  );
}
