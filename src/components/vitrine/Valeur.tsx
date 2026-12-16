import { estACompleter } from "@/lib/marque";

/** Affiche une information de l'éditeur ; surligne celles qui restent à compléter avant la mise en ligne. */
export function Valeur({ v }: { v: string }) {
  return estACompleter(v) ? <mark className="a-completer">{v}</mark> : <>{v}</>;
}
