import Link from "next/link";
import { FormulaireAction } from "@/components/FormulaireAction";
import { inscription } from "../login/actions";

export default function PageInscription() {
  return (
    <main className="mx-auto mt-24 max-w-sm px-4">
      <h1 className="titre mb-1">Créer un compte</h1>
      <p className="mb-4 text-sm text-discret">30 jours d'essai, sans carte bancaire.</p>
      <div className="carte">
        <FormulaireAction action={inscription} libelle="Créer mon compte">
          <label className="etiquette" htmlFor="email">Email professionnel</label>
          <input id="email" name="email" type="email" autoComplete="email" className="champ mb-3" required />
          <label className="etiquette" htmlFor="password">Mot de passe (10 caractères min.)</label>
          <input id="password" name="password" type="password" minLength={10} autoComplete="new-password" className="champ mb-3" required />
          <label className="flex items-start gap-2 text-xs text-discret">
            <input type="checkbox" name="cgu" required className="mt-0.5" />
            J'accepte les{" "}
            <Link href="/legal/conditions" target="_blank" className="text-accent underline">conditions générales</Link> et la{" "}
            <Link href="/legal/confidentialite" target="_blank" className="text-accent underline">politique de confidentialité</Link>{" "}
            (données hébergées dans l'UE).
          </label>
        </FormulaireAction>
      </div>
      <p className="mt-3 text-sm"><Link href="/login" className="text-accent hover:underline">J'ai déjà un compte</Link></p>
    </main>
  );
}
