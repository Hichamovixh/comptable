import Link from "next/link";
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
type Invitation = { id: string; email: string; role: string; bloquee_le: string | null };

export default async function PageEquipe() {
  const { supabase, entreprise, estAdmin, userId } = await contexte();
  const [{ data: m }, { data: i }, { data: places }] = await Promise.all([
    supabase.from("membres").select("user_id, role, email").eq("entreprise_id", entreprise.id).order("created_at"),
    estAdmin
      ? supabase.from("invitations").select("id, email, role, bloquee_le").eq("entreprise_id", entreprise.id)
      : Promise.resolve({ data: [] }),
    supabase.rpc("places_restantes", { p_entreprise: entreprise.id }),
  ]);
  const membres = (m ?? []) as Membre[];
  const invitations = (i ?? []) as Invitation[];
  const comptables = membres.filter((x) => x.role === "comptable");
  const comptablesInvites = invitations.filter((x) => x.role === "comptable");
  const bloquees = invitations.filter((x) => x.bloquee_le);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="titre">Équipe et accès</h1>
        <p className="text-sm text-discret">
          Donnez accès à un associé, un collaborateur ou votre expert-comptable (lecture seule, avec l'export FEC).{" "}
          <Link href="/aide#expert-comptable" className="text-accent hover:underline">Comment ça marche ?</Link>
        </p>
      </div>
      <div className="carte overflow-x-auto">
        <table className="tableau">
          <thead><tr><th>Email</th><th>Rôle</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {membres.map((x) => (
              <tr key={x.user_id}>
                <td>{x.email || x.user_id.slice(0, 8)}{x.user_id === userId && " (vous)"}</td>
                <td>{LIBELLES[x.role]}</td>
                <td className="text-right">
                  {estAdmin && x.role !== "proprietaire" && x.user_id !== userId && (
                    <FormulaireAction action={retirerMembre.bind(null, x.user_id)} libelle="Retirer" variante="danger" confirmation={`Retirer l'accès de ${x.email || "ce membre"} à ${entreprise.raison_sociale} ?`} descriptionBouton={`Retirer l'accès de ${x.email || "ce membre"}`}>{null}</FormulaireAction>
                  )}
                </td>
              </tr>
            ))}
            {invitations.map((x) => (
              <tr key={x.id}>
                <td>
                  {x.email} <span className="pastille">en attente</span>
                  {x.bloquee_le && <span className="pastille border-danger text-danger">bloquée par l'offre Solo</span>}
                </td>
                <td>{LIBELLES[x.role]}</td>
                <td className="text-right">
                  <FormulaireAction action={annulerInvitation.bind(null, x.id)} libelle="Annuler" variante="normal" confirmation={`Annuler l'invitation de ${x.email} ?`} descriptionBouton={`Annuler l'invitation de ${x.email}`}>{null}</FormulaireAction>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <section className="carte space-y-2 text-sm" aria-labelledby="titre-expert-comptable">
        <h2 id="titre-expert-comptable" className="font-medium">Votre expert-comptable</h2>
        {comptables.length > 0 ? (
          <p>
            <span className="pastille border-succes text-succes">Accès actif</span>{" "}
            {comptables.map((x) => x.email || "Expert-comptable").join(", ")} suit {entreprise.raison_sociale} en lecture seule.
          </p>
        ) : comptablesInvites.length > 0 ? (
          <p>
            <span className="pastille">Invitation en attente</span>{" "}
            {comptablesInvites.map((x) => x.email).join(", ")} : l'accès s'ouvre dès sa connexion avec cette adresse.
          </p>
        ) : (
          <p>
            {estAdmin
              ? "Invitez-le ci-dessous avec son adresse email professionnelle et le rôle « Expert-comptable » : inutile de lui envoyer des exports chaque mois."
              : "Un administrateur peut l'inviter avec son adresse email et le rôle « Expert-comptable »."}
          </p>
        )}
        <ul className="list-disc space-y-1 pl-5 text-discret">
          <li>
            <strong className="text-texte">Ce qu'il voit</strong> : devis, factures, encaissements, dépenses et leurs justificatifs, banque,
            TVA, journal, bilan et clôture ; il télécharge le FEC quand il veut.
          </li>
          <li><strong className="text-texte">Ce qu'il ne peut pas faire</strong> : modifier, émettre, supprimer ou inviter. Vous retirez son accès à tout moment.</li>
          <li>
            <strong className="text-texte">Son espace cabinet</strong> : s'il suit plusieurs clients sur l'application, il les retrouve tous sur un seul
            écran avec les points à traiter (justificatifs manquants, opérations bancaires non rapprochées, brouillons, TVA, clôture).
          </li>
          <li>Son accès ne compte pas dans la limite d'utilisateurs de l'offre Solo et ne lui coûte rien.</li>
        </ul>
      </section>
      {estAdmin && bloquees.length > 0 && (
        <p className="carte border-danger text-sm" role="status">
          {bloquees.map((x) => x.email).join(", ")} a tenté de rejoindre {entreprise.raison_sociale}, mais l'offre Solo est limitée à un seul
          utilisateur : l'invitation reste en attente. Passez à l'offre Pro depuis{" "}
          <Link href="/abonnement" className="text-accent underline">Abonnement</Link> (l'accès s'ouvrira à sa prochaine connexion), invitez
          plutôt cette personne comme expert-comptable (lecture seule, sans limite), ou annulez l'invitation.
        </p>
      )}
      {estAdmin && places === 0 && (
        <p className="carte text-sm">
          Offre Solo : un seul utilisateur. Vous pouvez inviter votre expert-comptable (lecture seule) ;
          pour ajouter des collaborateurs, passez à l'offre Pro depuis <Link href="/abonnement" className="text-accent underline">Abonnement</Link>.
        </p>
      )}
      {estAdmin && (
        <FormulaireAction action={inviter} libelle="Inviter" className="carte">
          <h2 className="mb-2 font-medium">Inviter une personne</h2>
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
          <p className="mt-2 text-xs text-discret">
            Aucun email n'est envoyé automatiquement : prévenez la personne et donnez-lui l'adresse de l'application. Elle accède à
            l'entreprise en se connectant, ou en créant son compte, avec exactement cet email.
          </p>
        </FormulaireAction>
      )}
    </div>
  );
}
