import { Simulateur } from "@/components/Simulateur";
import { contexte } from "@/lib/auth";
import { compteDeResultat, type Solde } from "@/lib/etats";
import { eur } from "@/lib/format";
import { exerciceCourant } from "@/lib/periodes";

export default async function PageSimulateur() {
  const { supabase, entreprise } = await contexte();
  const ex = exerciceCourant(entreprise);
  const { data } = await supabase.rpc("soldes", { p_entreprise: entreprise.id, p_debut: ex.debut, p_fin: ex.fin });
  const soldes = (data ?? []) as Solde[];
  const cr = compteDeResultat(soldes);
  const remunerationComptabilisee = soldes
    .filter((s) => /^64[1-8]/.test(s.compte_num))
    .reduce((t, s) => t + Number(s.debit) - Number(s.credit), 0);
  const beneficeAvantRemuneration = cr.resultat + cr.impot + remunerationComptabilisee;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="titre">Salaire ou dividendes ?</h1>
        <p className="text-sm text-discret">
          Simulateur pour président de SASU (taux 2026). Bénéfice pré-rempli avec votre {ex.libelle.toLowerCase()} :{" "}
          {eur(beneficeAvantRemuneration)} avant rémunération et IS.
          {entreprise.forme_juridique !== "SASU" && entreprise.forme_juridique !== "SAS" && " Attention : votre forme juridique n'est pas une SAS/SASU, les règles sociales diffèrent (gérant majoritaire de SARL/EURL : cotisations TNS, dividendes en partie soumis à cotisations)."}
        </p>
      </div>
      <Simulateur beneficeInitial={beneficeAvantRemuneration} />
    </div>
  );
}
