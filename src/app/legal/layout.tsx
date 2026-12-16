import { EnTetePublic } from "@/components/vitrine/EnTetePublic";
import { NavLegale } from "@/components/vitrine/NavLegale";
import { PiedPublic } from "@/components/vitrine/PiedPublic";
import { Valeur } from "@/components/vitrine/Valeur";
import { TEXTES_LEGAUX_RELUS, VERSION_TEXTES_LEGAUX } from "@/lib/marque";

export default function LayoutLegal({ children }: LayoutProps<"/legal">) {
  return (
    <div className="min-h-screen overflow-x-clip">
      <EnTetePublic />
      <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-8 px-4 py-10 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-12">
        <aside className="lg:sticky lg:top-20 lg:self-start">
          <NavLegale />
        </aside>
        <main id="contenu" className="min-w-0 max-w-3xl">
          {!TEXTES_LEGAUX_RELUS && (
            <div role="note" className="mb-8 rounded-lg border border-danger/60 bg-danger/5 p-4 text-sm leading-relaxed">
              <p className="font-semibold text-danger">Document à faire relire par un juriste avant mise en ligne</p>
              <p className="mt-1 text-texte">
                Ce texte est un brouillon établi d'après le fonctionnement réel de l'application. Les passages surlignés{" "}
                <mark className="a-completer">[À COMPLÉTER : …]</mark> sont à renseigner dans <code>src/lib/marque.ts</code> ou dans la page concernée.
                Retirez cet encart (TEXTES_LEGAUX_RELUS) une fois les textes validés.
              </p>
            </div>
          )}
          <article className="text-[0.95rem] leading-relaxed [&_h1]:text-3xl [&_h1]:font-semibold [&_h1]:tracking-tight [&_h2]:mb-2 [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-semibold [&_h3]:mb-1.5 [&_h3]:mt-6 [&_h3]:font-semibold [&_li]:mb-1.5 [&_li]:ml-5 [&_li]:list-disc [&_p]:mb-3 [&_table]:my-4 [&_table]:w-full [&_table]:text-sm [&_td]:border-b [&_td]:border-bord [&_td]:py-2 [&_td]:pr-3 [&_td]:align-top [&_th]:border-b [&_th]:border-bord [&_th]:py-2 [&_th]:pr-3 [&_th]:text-left [&_th]:align-bottom [&_th]:font-medium [&_ul]:mb-3 [&_a]:text-accent [&_a]:underline-offset-2 hover:[&_a]:underline">
            {children}
            <p className="mt-10 border-t border-bord pt-4 text-sm text-discret">
              Version : <Valeur v={VERSION_TEXTES_LEGAUX} />
            </p>
          </article>
        </main>
      </div>
      <PiedPublic />
    </div>
  );
}
