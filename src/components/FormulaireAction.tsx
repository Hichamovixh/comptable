"use client";

import { useActionState, type ReactNode } from "react";
import type { EtatAction } from "@/lib/types";

type Props = {
  action: (etat: EtatAction, fd: FormData) => Promise<EtatAction>;
  children: ReactNode;
  libelle?: string;
  variante?: "primaire" | "normal" | "danger";
  confirmation?: string;
  className?: string;
};

export function FormulaireAction({
  action,
  children,
  libelle = "Enregistrer",
  variante = "primaire",
  confirmation,
  className,
}: Props) {
  const [etat, envoyer, enCours] = useActionState(action, {});
  const classeBouton = variante === "primaire" ? "btn-primaire" : variante === "danger" ? "btn-danger" : "btn";

  return (
    <form
      action={envoyer}
      className={className}
      onSubmit={(e) => {
        if (confirmation && !window.confirm(confirmation)) e.preventDefault();
      }}
    >
      {children}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="submit" className={classeBouton} disabled={enCours}>
          {enCours ? "…" : libelle}
        </button>
        {etat.erreur && <p className="text-sm text-danger" role="alert">{etat.erreur}</p>}
        {etat.ok && !etat.erreur && <p className="text-sm text-succes">{etat.ok}</p>}
      </div>
    </form>
  );
}
