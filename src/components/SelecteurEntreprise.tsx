"use client";

import { useRouter } from "next/navigation";
import { changerEntreprise } from "@/app/bienvenue/actions";

type Props = { courante: string; adhesions: { id: string; nom: string }[] };

export function SelecteurEntreprise({ courante, adhesions }: Props) {
  const router = useRouter();
  return (
    <form action={changerEntreprise}>
      <select
        name="entreprise_id"
        defaultValue={courante}
        aria-label="Entreprise"
        className="champ w-full py-1 font-medium"
        onChange={(e) => {
          if (e.target.value === "__nouvelle") router.push("/bienvenue");
          else e.currentTarget.form?.requestSubmit();
        }}
      >
        {adhesions.map((a) => (
          <option key={a.id} value={a.id}>{a.nom}</option>
        ))}
        <option value="__nouvelle">+ Ajouter une entreprise</option>
      </select>
    </form>
  );
}
