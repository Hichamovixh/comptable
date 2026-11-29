import { FormFacture } from "@/components/FormFacture";
import { contexte } from "@/lib/auth";
import { listerClients } from "@/lib/requetes";
import { creerFacture } from "../actions";

export default async function PageNouvelleFacture() {
  const [clients, { entreprise }] = await Promise.all([listerClients(), contexte()]);
  return (
    <div className="space-y-4">
      <h1 className="titre">Nouvelle facture</h1>
      <p className="text-sm text-discret">Elle reste en brouillon (modifiable, sans numéro) jusqu'à son émission.</p>
      <FormFacture action={creerFacture} clients={clients} franchise={entreprise.regime_tva === "franchise"} />
    </div>
  );
}
