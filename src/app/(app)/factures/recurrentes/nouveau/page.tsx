import { FormModele } from "@/components/FormModele";
import { contexte } from "@/lib/auth";
import { emailConfigure } from "@/lib/email";
import { listerArticles, listerClients } from "@/lib/requetes";
import { creerModele } from "../actions";

export default async function PageNouvelleRecurrence(props: PageProps<"/factures/recurrentes/nouveau">) {
  const sp = await props.searchParams;
  const [clients, articles, { entreprise }] = await Promise.all([listerClients(), listerArticles(), contexte()]);
  const preselection = typeof sp.client === "string" && clients.some((c) => c.id === sp.client) ? sp.client : undefined;
  return (
    <div className="space-y-4">
      <h1 className="titre">Nouvelle facturation récurrente</h1>
      <FormModele
        action={creerModele}
        clients={clients}
        articles={articles}
        franchise={entreprise.regime_tva === "franchise"}
        envoiDirect={emailConfigure()}
        clientPreselectionne={preselection}
      />
    </div>
  );
}
