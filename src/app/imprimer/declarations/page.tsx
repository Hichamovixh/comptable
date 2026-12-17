import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BoutonImprimer } from "@/components/BoutonImprimer";
import { AvertissementCases, TableauDeclaration } from "@/components/TableauDeclaration";
import { contexte } from "@/lib/auth";
import { construireExport } from "@/lib/declarations/export";
import { dateFr } from "@/lib/format";

export const metadata: Metadata = { title: "Déclaration à imprimer" };

export default async function ImprimerDeclarations(props: PageProps<"/imprimer/declarations">) {
  const sp = await props.searchParams;
  const { supabase, entreprise } = await contexte();
  const x = await construireExport(supabase, entreprise, sp);
  if (!x) notFound();
  return (
    <div className="mx-auto max-w-[210mm] space-y-4 bg-white p-4 text-[12px] leading-snug text-black sm:p-8 print:p-0">
      <div className="no-print flex justify-end"><BoutonImprimer /></div>
      <header>
        <p className="text-lg font-bold">{entreprise.raison_sociale}</p>
        <p>SIREN {entreprise.siren}{entreprise.tva_intra ? ` · TVA ${entreprise.tva_intra}` : ""}</p>
        <h1 className="mt-2 text-xl font-bold">{x.titre}</h1>
        <p className="text-xs">Document préparatoire établi le {dateFr(new Date().toISOString().slice(0, 10))} à partir de la comptabilité — à recopier dans l&apos;espace professionnel impots.gouv.fr, ne vaut pas déclaration.</p>
      </header>
      <AvertissementCases />
      {x.declarations.map((d) => <TableauDeclaration key={d.formulaire + d.titre} d={d} details={false} />)}
    </div>
  );
}
