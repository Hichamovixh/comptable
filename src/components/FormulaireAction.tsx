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
  /** Nom accessible du bouton quand le libellé visible est court (ex. « × ») */
  descriptionBouton?: string;
};

export function FormulaireAction({
  action,
  children,
  libelle = "Enregistrer",
  variante = "primaire",
  confirmation,
  className,
  descriptionBouton,
}: Props) {
  const [etat, envoyer, enCours] = useActionState(action, {});
  const classeBouton = variante === "primaire" ? "btn-primaire" : variante === "danger" ? "btn-danger" : "btn";
  // Bouton seul (sans champs) : pas de marge, s'aligne avec les autres boutons
  const seul = children === null || children === undefined;

  return (
    <form
      action={envoyer}
      className={className ?? (seul ? "inline-flex" : undefined)}
      onSubmit={(e) => {
        if (confirmation && !window.confirm(confirmation)) e.preventDefault();
      }}
    >
      {children}
      <div className={seul ? "flex flex-wrap items-center gap-2" : "mt-3 flex flex-wrap items-center gap-3"}>
        <button
          type="submit"
          className={classeBouton}
          disabled={enCours}
          aria-busy={enCours}
          aria-label={descriptionBouton}
          title={descriptionBouton}
        >
          {enCours ? (libelle.length <= 3 ? "…" : "En cours…") : libelle}
        </button>
        {etat.erreur && <p className="text-sm text-danger" role="alert">{etat.erreur}</p>}
        {etat.ok && !etat.erreur && <p className="text-sm text-succes" role="status">{etat.ok}</p>}
      </div>
    </form>
  );
}
