"use client";

import { useActionState, type ReactNode } from "react";
import type { EtatAction } from "@/lib/types";
import { useAnnonce } from "./ZoneAnnonces";

type Props = {
  action: (etat: EtatAction, fd: FormData) => Promise<EtatAction>;
  children: ReactNode;
  libelle?: string;
  variante?: "primaire" | "normal" | "danger";
  confirmation?: string;
  className?: string;
  /** Nom accessible du bouton quand le libellé visible est court (ex. « × ») */
  descriptionBouton?: string;
  /**
   * Succès annoncé dans la ZoneAnnonces englobante (qui reste affichée) au lieu d'à côté du bouton :
   * pour une action dont le bouton disparaît à la revalidation (dotations, IS, clôture, réouverture…).
   */
  annoncer?: boolean;
};

export function FormulaireAction({
  action,
  children,
  libelle = "Enregistrer",
  variante = "primaire",
  confirmation,
  className,
  descriptionBouton,
  annoncer = false,
}: Props) {
  const annonce = useAnnonce();
  const zone = annoncer ? annonce : null;
  // Annonce faite dans l'action même : le composant peut être démonté par la revalidation
  // avant d'afficher son nouvel état, la zone englobante non. Sans annonce, l'action serveur est
  // passée telle quelle (envoi du formulaire possible avant le chargement du JavaScript).
  const actionAnnoncee = zone
    ? async (precedent: EtatAction, fd: FormData): Promise<EtatAction> => {
        const r = await action(precedent, fd);
        if (r.ok && !r.erreur) zone(r.ok);
        return r;
      }
    : action;
  const [etat, envoyer, enCours] = useActionState(actionAnnoncee, {});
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
        {etat.ok && !etat.erreur && !zone && <p className="text-sm text-succes" role="status">{etat.ok}</p>}
      </div>
    </form>
  );
}
