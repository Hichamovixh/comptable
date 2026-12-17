import Link from "next/link";
import { InvitationsEnAttente } from "@/components/InvitationsEnAttente";
import { session } from "@/lib/auth";
import { FormEntreprise } from "./FormEntreprise";

export default async function PageBienvenue() {
  const { supabase, userId } = await session();
  const { count } = await supabase.from("membres").select("entreprise_id", { count: "exact", head: true }).eq("user_id", userId);

  return (
    <main className="mx-auto mt-16 max-w-xl px-4">
      <h1 className="titre mb-1">{count ? "Ajouter une entreprise" : "Bienvenue"}</h1>
      <p className="mb-4 text-sm text-discret">
        Saisissez votre SIREN : on récupère raison sociale, adresse, code APE et numéro de TVA depuis l'annuaire officiel.
      </p>
      <div className="mb-4">
        <InvitationsEnAttente supabase={supabase} />
      </div>
      <FormEntreprise />
      {Boolean(count) && <p className="mt-3 text-sm"><Link href="/tableau-de-bord" className="text-accent hover:underline">← Retour</Link></p>}
    </main>
  );
}
