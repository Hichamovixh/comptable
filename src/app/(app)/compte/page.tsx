import { FormulaireAction } from "@/components/FormulaireAction";
import { session } from "@/lib/auth";
import { changerMotDePasse } from "./actions";

export default async function PageCompte() {
  const { email } = await session();
  return (
    <div className="max-w-md space-y-4">
      <h1 className="titre">Mon compte</h1>
      <p className="text-sm text-discret">{email}</p>
      <FormulaireAction action={changerMotDePasse} className="carte" libelle="Changer le mot de passe">
        <label className="etiquette" htmlFor="password">Nouveau mot de passe</label>
        <input id="password" name="password" type="password" minLength={10} autoComplete="new-password" className="champ" aria-describedby="password-aide" required />
        <p id="password-aide" className="mt-1 text-xs text-discret">10 caractères minimum.</p>
      </FormulaireAction>
    </div>
  );
}
