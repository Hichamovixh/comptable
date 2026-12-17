import { FormFacture } from "@/components/FormFacture";
import { contexte } from "@/lib/auth";
import { comptesActifs } from "@/lib/banque/comptes";
import { listerComptesBancaires } from "@/lib/banque/requetes";
import { listerArticles, listerClients } from "@/lib/requetes";
import { creerFacture } from "../actions";

export default async function PageNouvelleFacture(props: PageProps<"/factures/nouvelle">) {
  const sp = await props.searchParams;
  const [clients, articles, { supabase, entreprise }] = await Promise.all([listerClients(), listerArticles(), contexte()]);
  const comptesBancaires = comptesActifs(await listerComptesBancaires(supabase, entreprise.id));
  const preselection = typeof sp.client === "string" && clients.some((c) => c.id === sp.client) ? sp.client : undefined;
  return (
    <div className="space-y-4">
      <h1 className="titre">Nouvelle facture</h1>
      <p className="text-sm text-discret">Elle reste en brouillon (modifiable, sans numéro) jusqu'à son émission.</p>
      <FormFacture
        action={creerFacture}
        clients={clients}
        articles={articles}
        clientPreselectionne={preselection}
        franchise={entreprise.regime_tva === "franchise"}
        comptesBancaires={comptesBancaires}
      />
    </div>
  );
}
