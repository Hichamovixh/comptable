"use client";

import { useActionState, useRef, useState } from "react";
import { ACCEPT_JUSTIFICATIF, TAILLE_MAX_JUSTIFICATIF } from "@/lib/justificatifs";
import type { EtatAction } from "@/lib/types";

type Props = {
  action: (etat: EtatAction, fd: FormData) => Promise<EtatAction>;
  /** Fournisseur de la dépense, pour le nom accessible */
  fournisseur: string;
};

/** Bouton « Joindre » : choisit le fichier et l'envoie aussitôt (justificatif manquant d'une dépense existante). */
export function JoindreJustificatif({ action, fournisseur }: Props) {
  const [etat, envoyer, enCours] = useActionState(action, {});
  const formulaire = useRef<HTMLFormElement>(null);
  const [erreurLocale, setErreurLocale] = useState("");

  return (
    <form ref={formulaire} action={envoyer} className="flex flex-col items-start gap-1">
      <label
        className={`btn cursor-pointer px-2 py-1 text-xs focus-within:outline-2 focus-within:outline-accent ${enCours ? "pointer-events-none opacity-60" : ""}`}
        aria-busy={enCours}
      >
        {enCours ? "Envoi…" : "Joindre"}
        <input
          type="file"
          name="justificatif"
          accept={ACCEPT_JUSTIFICATIF}
          className="sr-only"
          disabled={enCours}
          aria-label={`Joindre un justificatif à la dépense ${fournisseur} (PDF ou photo, 10 Mo maximum)`}
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            if (!f) return;
            if (f.size > TAILLE_MAX_JUSTIFICATIF) {
              setErreurLocale("10 Mo maximum");
              e.currentTarget.value = "";
              return;
            }
            setErreurLocale("");
            formulaire.current?.requestSubmit();
          }}
        />
      </label>
      {(erreurLocale || etat.erreur) && (
        <p className="max-w-48 text-xs text-danger" role="alert">{erreurLocale || etat.erreur}</p>
      )}
    </form>
  );
}

