import Link from "next/link";
import { afficherAssistant, masquerAssistant } from "@/app/(app)/tableau-de-bord/actions";
import { FormulaireAction } from "@/components/FormulaireAction";
import { etapesDemarrage, progression, type CompteursDemarrage, type EntrepriseDemarrage } from "@/lib/demarrage";

/** Assistant de démarrage : étapes calculées depuis les données, masquable par chaque utilisateur. */
export function AssistantDemarrage({ entreprise, compteurs, masque }: { entreprise: EntrepriseDemarrage; compteurs: CompteursDemarrage; masque: boolean }) {
  const etapes = etapesDemarrage(entreprise, compteurs);
  const p = progression(etapes);
  if (p.faites === p.total) return null;
  if (masque) {
    return p.termine ? null : (
      <div className="flex justify-end text-xs">
        <FormulaireAction action={afficherAssistant} libelle={`Afficher l'assistant de démarrage (${p.faites}/${p.total})`} variante="normal">{null}</FormulaireAction>
      </div>
    );
  }
  return (
    <section className="carte space-y-3" aria-labelledby="assistant-titre">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="assistant-titre" className="mr-auto font-medium">{p.termine ? "Bien démarré ! Encore quelques options" : "Pour bien démarrer"}</h2>
        <span className="text-sm tabular-nums text-discret">{p.faites} / {p.total}</span>
        <FormulaireAction action={masquerAssistant} libelle="Masquer" variante="normal" descriptionBouton="Masquer l'assistant de démarrage">{null}</FormulaireAction>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-bord" role="progressbar" aria-valuemin={0} aria-valuemax={p.total} aria-valuenow={p.faites} aria-label="Progression du démarrage">
        <div className="h-full bg-accent" style={{ width: `${Math.round((p.faites / p.total) * 100)}%` }} />
      </div>
      <ol className="grid list-none gap-2 p-0 sm:grid-cols-2">
        {etapes.map((e) => (
          <li key={e.cle} className={`rounded-md border border-bord p-3 text-sm ${e.fait ? "opacity-70" : ""}`}>
            <p className="font-medium">
              <span aria-hidden className={e.fait ? "text-succes" : "text-discret"}>{e.fait ? "✓ " : "○ "}</span>
              {e.titre}
              {e.fait && <span className="sr-only"> (fait)</span>}
              {e.facultative && !e.fait && <span className="ml-1 text-xs font-normal text-discret">(facultatif)</span>}
            </p>
            <p className="mt-1 text-xs text-discret">{e.detail}</p>
            {!e.fait && (
              <p className="mt-2 flex flex-wrap gap-3">
                {e.liens.map((l) => <Link key={l.href} href={l.href} className="text-accent hover:underline">{l.libelle} →</Link>)}
              </p>
            )}
          </li>
        ))}
      </ol>
      <p className="text-xs text-discret">
        Besoin d'un coup de main ? <Link href="/aide#demarrer" className="text-accent hover:underline">Consultez le guide de démarrage</Link>.
      </p>
    </section>
  );
}
