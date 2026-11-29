import Link from "next/link";
import { FormulaireAction } from "@/components/FormulaireAction";
import { motDePasseOublie } from "../login/actions";

export default function PageMotDePasse() {
  return (
    <main className="mx-auto mt-24 max-w-sm px-4">
      <h1 className="titre mb-4">Mot de passe oublié</h1>
      <div className="carte">
        <FormulaireAction action={motDePasseOublie} libelle="Recevoir un lien">
          <label className="etiquette" htmlFor="email">Email</label>
          <input id="email" name="email" type="email" autoComplete="email" className="champ" required />
        </FormulaireAction>
      </div>
      <p className="mt-3 text-sm"><Link href="/login" className="text-accent hover:underline">Retour à la connexion</Link></p>
    </main>
  );
}
