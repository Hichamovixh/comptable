import { FormulaireAction } from "@/components/FormulaireAction";
import { contexte } from "@/lib/auth";
import { annulerInvitation, inviter, retirerMembre } from "./actions";

const LIBELLES: Record<string, string> = {
  proprietaire: "Propriétaire",
  admin: "Administrateur",
  membre: "Membre (devis, factures, dépenses)",
  comptable: "Expert-comptable (lecture seule + FEC)",
};

type Membre = { user_id: string; role: string; email: string };
type Invitation = { id: string; email: string; role: string };

export default async function PageEquipe() {
  const { supabase, entreprise, estAdmin, userId } = await contexte();
  const [{ data: m }, { data: i }, { data: places }] = await Promise.all([
    supabase.from("membres").select("user_id, role, email").eq("entreprise_id", entreprise.id).order("created_at"),
    estAdmin
      ? supabase.from("invitations").select("id, email, role").eq("entreprise_id", entreprise.id)
      : Promise.resolve({ data: [] }),
    supabase.rpc("places_restantes", { p_entreprise: entreprise.id }),
  ]);
  const membres = (m ?? []) as Membre[];
  const invitations = (i ?? []) as Invitation[];

  return (
    <div className="space-y-4">
      <h1 className="titre">Équipe et accès</h1>
      <div className="carte overflow-x-auto">
        <table className="tableau">
          <thead><tr><th>Email</th><th>Rôle</th><th /></tr></thead>
          <tbody>
            {membres.map((x) => (
              <tr key={x.user_id}>
                <td>{x.email || x.user_id.slice(0, 8)}{x.user_id === userId && " (vous)"}</td>
                <td>{LIBELLES[x.role]}</td>
                <td className="text-right">
                  {estAdmin && x.role !== "proprietaire" && x.user_id !== userId && (
                    <FormulaireAction action={retirerMembre.bind(null, x.user_id)} libelle="Retirer" variante="danger" confirmation="Retirer cet accès ?">{null}</FormulaireAction>
                  )}
                </td>
              </tr>
            ))}
            {invitations.map((x) => (
              <tr key={x.id}>
                <td>{x.email} <span className="pastille">en attente</span></td>
                <td>{LIBELLES[x.role]}</td>
                <td className="text-right">
                  <FormulaireAction action={annulerInvitation.bind(null, x.id)} libelle="Annuler" variante="normal">{null}</FormulaireAction>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {estAdmin && places === 0 && (
        <p className="carte text-sm">
          Offre Solo : un seul utilisateur. Vous pouvez inviter votre expert-comptable (lecture seule) ;
          pour ajouter des collaborateurs, passez à l'offre Pro depuis <a href="/abonnement" className="text-accent underline">Abonnement</a>.
        </p>
      )}
      {estAdmin && (
        <FormulaireAction action={inviter} libelle="Inviter" className="carte">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="etiquette" htmlFor="email">Email</label>
              <input id="email" name="email" type="email" className="champ" required />
            </div>
            <div>
              <label className="etiquette" htmlFor="role">Rôle</label>
              <select id="role" name="role" defaultValue="comptable" className="champ">
                <option value="comptable">{LIBELLES.comptable}</option>
                <option value="membre">{LIBELLES.membre}</option>
                <option value="admin">{LIBELLES.admin}</option>
              </select>
            </div>
          </div>
        </FormulaireAction>
      )}
    </div>
  );
}
