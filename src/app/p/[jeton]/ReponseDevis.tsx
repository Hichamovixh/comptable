"use client";

import { useActionState, useState } from "react";
import type { EtatAction } from "@/lib/types";

export function ReponseDevis({ action }: { action: (e: EtatAction, fd: FormData) => Promise<EtatAction> }) {
  const [etat, envoyer, enCours] = useActionState(action, {});
  const [refus, setRefus] = useState(false);
  if (etat.ok) return <p className="carte no-print border-succes text-center text-succes">{etat.ok}</p>;

  return (
    <form action={envoyer} className="carte no-print mx-auto max-w-[210mm] space-y-3">
      <h2 className="text-lg font-semibold">{refus ? "Décliner ce devis" : "Accepter ce devis"}</h2>
      <input type="hidden" name="decision" value={refus ? "refuser" : "accepter"} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="etiquette" htmlFor="nom">Vos nom et prénom</label>
          <input id="nom" name="nom" className="champ" autoComplete="name" required minLength={2} />
        </div>
        <div>
          <label className="etiquette" htmlFor="commentaire">{refus ? "Motif (facultatif)" : "Commentaire (facultatif)"}</label>
          <input id="commentaire" name="commentaire" className="champ" />
        </div>
      </div>
      {!refus && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="bon_pour_accord" className="mt-1" required />
          <span>« Bon pour accord » : j'accepte ce devis et ses conditions, et je suis habilité(e) à engager mon organisation.</span>
        </label>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={refus ? "btn-danger" : "btn-primaire"} disabled={enCours}>
          {enCours ? "…" : refus ? "Confirmer le refus" : "Accepter le devis"}
        </button>
        <button type="button" className="text-sm text-discret underline" onClick={() => setRefus(!refus)}>
          {refus ? "Revenir à l'acceptation" : "Je souhaite décliner"}
        </button>
        {etat.erreur && <span className="text-sm text-danger" role="alert">{etat.erreur}</span>}
      </div>
      <p className="text-xs text-discret">Votre nom, la date et l'heure sont enregistrés comme preuve de votre réponse.</p>
    </form>
  );
}
