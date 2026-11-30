import { FormDevis } from "@/components/FormDevis";
import { contexte } from "@/lib/auth";
import { listerArticles, listerClients } from "@/lib/requetes";
import { creerDevis } from "../actions";

export default async function PageNouveauDevis(props: PageProps<"/devis/nouveau">) {
  const sp = await props.searchParams;
  const [clients, articles, { entreprise }] = await Promise.all([listerClients(), listerArticles(), contexte()]);
  const preselection = typeof sp.client === "string" && clients.some((c) => c.id === sp.client) ? sp.client : undefined;
  return (
    <div className="space-y-4">
      <h1 className="titre">Nouveau devis</h1>
      <FormDevis
        action={creerDevis}
        clients={clients}
        articles={articles}
        clientPreselectionne={preselection}
        franchise={entreprise.regime_tva === "franchise"}
      />
    </div>
  );
}
