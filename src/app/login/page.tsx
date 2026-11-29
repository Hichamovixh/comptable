import Link from "next/link";
import { FormulaireAction } from "@/components/FormulaireAction";
import { connexion } from "./actions";

export default function PageLogin() {
  return (
    <main className="mx-auto mt-24 max-w-sm px-4">
      <h1 className="titre mb-1">Connexion</h1>
      <p className="mb-4 text-sm text-discret">Devis, factures, TVA et comptabilité, sans y passer vos soirées.</p>
      <div className="carte">
        <FormulaireAction action={connexion} libelle="Se connecter">
          <label className="etiquette" htmlFor="email">Email</label>
          <input id="email" name="email" type="email" autoComplete="email" className="champ mb-3" required />
          <label className="etiquette" htmlFor="password">Mot de passe</label>
          <input id="password" name="password" type="password" autoComplete="current-password" className="champ" required />
        </FormulaireAction>
      </div>
      <div className="mt-3 flex justify-between text-sm">
        <Link href="/inscription" className="text-accent hover:underline">Créer un compte</Link>
        <Link href="/mot-de-passe" className="text-discret hover:underline">Mot de passe oublié</Link>
      </div>
    </main>
  );
}
