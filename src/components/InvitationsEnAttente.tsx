import type { SupabaseClient } from "@supabase/supabase-js";
import { reessayerInvitations } from "@/app/bienvenue/actions";
import { dateFr } from "@/lib/format";
import { FormulaireAction } from "./FormulaireAction";

type InvitationEnAttente = {
  invitation_id: string;
  raison_sociale: string;
  role: string;
  invitee_le: string;
  bloquee_le: string | null;
  motif_blocage: string | null;
};

const ROLES: Record<string, string> = { admin: "administrateur", membre: "membre", comptable: "expert-comptable" };

/**
 * Invitations reçues par l'utilisateur connecté que l'acceptation automatique (à la connexion) n'a pas pu
 * traiter : aujourd'hui, une place refusée par l'offre Solo de l'entreprise qui invite. Rien si aucune.
 */
export async function InvitationsEnAttente({ supabase }: { supabase: SupabaseClient }) {
  const { data, error } = await supabase.rpc("mes_invitations_en_attente");
  if (error) {
    console.error("Invitations en attente", error.message);
    return null;
  }
  const bloquees = ((data ?? []) as InvitationEnAttente[]).filter((i) => i.bloquee_le);
  if (bloquees.length === 0) return null;
  return (
    <section className="carte space-y-2 border-danger text-sm" aria-labelledby="titre-invitations-bloquees">
      <h2 id="titre-invitations-bloquees" className="font-medium">Invitation en attente</h2>
      <ul className="list-disc space-y-1 pl-5">
        {bloquees.map((i) => (
          <li key={i.invitation_id}>
            <strong>{i.raison_sociale}</strong> vous a invité(e) comme {ROLES[i.role] ?? i.role} le {dateFr(i.invitee_le.slice(0, 10))}, mais
            l'accès n'a pas pu être ouvert : cette entreprise est à l'offre Solo (un seul utilisateur). Demandez à son administrateur
            de passer à l'offre Pro, ou de vous inviter comme expert-comptable (lecture seule, sans limite).
          </li>
        ))}
      </ul>
      <FormulaireAction action={reessayerInvitations} libelle="Réessayer" variante="normal">{null}</FormulaireAction>
    </section>
  );
}
