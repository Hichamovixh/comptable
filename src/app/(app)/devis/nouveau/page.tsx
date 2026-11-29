import { FormDevis } from "@/components/FormDevis";
import { contexte } from "@/lib/auth";
import { listerClients } from "@/lib/requetes";
import { creerDevis } from "../actions";

export default async function PageNouveauDevis() {
  const [clients, { entreprise }] = await Promise.all([listerClients(), contexte()]);
  return (
    <div className="space-y-4">
      <h1 className="titre">Nouveau devis</h1>
      <FormDevis action={creerDevis} clients={clients} franchise={entreprise.regime_tva === "franchise"} />
    </div>
  );
}
