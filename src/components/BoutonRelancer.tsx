"use client";

import { useActionState, useState, useTransition } from "react";
import { envoyerRelance, noterRelance, preparerRelance, type PreparationRelance } from "@/app/(app)/relances/actions";
import type { EtatAction } from "@/lib/types";

export function BoutonRelancer({ factureId, niveau, libelle }: { factureId: string; niveau: 1 | 2 | 3; libelle: string }) {
  const [prep, setPrep] = useState<PreparationRelance | null>(null);
  const [a, setA] = useState("");
  const [sujet, setSujet] = useState("");
  const [corps, setCorps] = useState("");
  const [message, setMessage] = useState("");
  const [enCours, demarrer] = useTransition();
  const action = async (e: EtatAction, fd: FormData): Promise<EtatAction> => envoyerRelance(factureId, niveau, e, fd);
  const [etat, envoyer, envoiEnCours] = useActionState(action, {});

  function ouvrir() {
    setMessage("");
    demarrer(async () => {
      const r = await preparerRelance(factureId, niveau);
      if ("erreur" in r) setMessage(r.erreur);
      else {
        setPrep(r);
        setA(r.destinataire);
        setSujet(r.sujet);
        setCorps(r.corps);
      }
    });
  }

  function noter(canal: "messagerie" | "manuel") {
    demarrer(async () => {
      const r = await noterRelance(factureId, niveau, canal, canal === "manuel" ? "téléphone / courrier" : a);
      setMessage(r.erreur ?? r.ok ?? "");
      if (!r.erreur && canal === "manuel") setPrep(null);
    });
  }

  if (etat.ok) return <span className="text-sm text-succes">{etat.ok}</span>;
  if (!prep) {
    return (
      <span className="inline-flex flex-col items-end">
        <button type="button" className="btn" onClick={ouvrir} disabled={enCours}>{enCours ? "…" : libelle}</button>
        {message && <span className="mt-1 text-xs text-discret">{message}</span>}
      </span>
    );
  }
  const mailto = `mailto:${encodeURIComponent(a)}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(corps)}`;
  return (
    <form action={envoyer} className="carte mt-2 w-full space-y-2 border-accent text-left">
      <input name="a" type="email" value={a} onChange={(e) => setA(e.target.value)} className="champ" placeholder="Email du client" aria-label="Destinataire" required />
      <input name="sujet" value={sujet} onChange={(e) => setSujet(e.target.value)} className="champ" aria-label="Objet" />
      <textarea name="corps" value={corps} onChange={(e) => setCorps(e.target.value)} rows={10} className="champ" aria-label="Message" />
      <div className="flex flex-wrap items-center gap-2">
        {prep.direct && <button type="submit" className="btn-primaire" disabled={envoiEnCours}>{envoiEnCours ? "Envoi…" : "Envoyer"}</button>}
        <a href={mailto} className={prep.direct ? "btn" : "btn-primaire"} onClick={() => noter("messagerie")}>Ouvrir dans ma messagerie</a>
        <button type="button" className="btn" onClick={() => noter("manuel")}>Relancé par téléphone / courrier</button>
        <button type="button" className="btn" onClick={() => setPrep(null)}>Annuler</button>
        {(etat.erreur || message) && <span className="text-sm text-discret">{etat.erreur || message}</span>}
      </div>
    </form>
  );
}
