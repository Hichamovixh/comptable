"use client";

import { useActionState, useState, useTransition } from "react";
import { envoyerRelance, noterRelance, preparerRelance, type PreparationRelance } from "@/app/(app)/relances/actions";
import type { EtatAction } from "@/lib/types";
import { useAnnonce } from "./ZoneAnnonces";

export function BoutonRelancer({ factureId, niveau, libelle, description }: { factureId: string; niveau: 1 | 2 | 3; libelle: string; description?: string }) {
  const [prep, setPrep] = useState<PreparationRelance | null>(null);
  const [a, setA] = useState("");
  const [sujet, setSujet] = useState("");
  const [corps, setCorps] = useState("");
  const [message, setMessage] = useState("");
  const [enCours, demarrer] = useTransition();
  // Page Relances : la facture quitte la liste une fois le palier traité (composant démonté) ;
  // la confirmation est alors annoncée dans la zone de la page, qui reste affichée.
  const annoncer = useAnnonce();
  const action = async (e: EtatAction, fd: FormData): Promise<EtatAction> => {
    const r = await envoyerRelance(factureId, niveau, e, fd);
    if (r.ok && !r.erreur) annoncer?.(r.ok);
    return r;
  };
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
      if (r.ok && !r.erreur && annoncer) annoncer(r.ok);
      else setMessage(r.erreur ?? r.ok ?? "");
      if (!r.erreur && canal === "manuel") setPrep(null);
    });
  }

  if (etat.ok) return annoncer ? null : <span className="text-sm text-succes" role="status">{etat.ok}</span>;
  if (!prep) {
    return (
      <span className="inline-flex flex-col items-end">
        <button type="button" className="btn" onClick={ouvrir} disabled={enCours} aria-busy={enCours} aria-label={description} title={description}>{enCours ? "Préparation…" : libelle}</button>
        {message && <span className="mt-1 text-xs text-discret" role="status">{message}</span>}
      </span>
    );
  }
  const mailto = `mailto:${encodeURIComponent(a)}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(corps)}`;
  return (
    <form action={envoyer} className="carte mt-2 w-full space-y-2 border-accent text-left" aria-label="Message de relance">
      <input name="a" type="email" value={a} onChange={(e) => setA(e.target.value)} className="champ" placeholder="Email du client" aria-label="Destinataire" required />
      <input name="sujet" value={sujet} onChange={(e) => setSujet(e.target.value)} className="champ" aria-label="Objet de l'email" />
      <textarea name="corps" value={corps} onChange={(e) => setCorps(e.target.value)} rows={10} className="champ" aria-label="Texte de la relance" />
      <div className="flex flex-wrap items-center gap-2">
        {prep.direct && <button type="submit" className="btn-primaire" disabled={envoiEnCours} aria-busy={envoiEnCours}>{envoiEnCours ? "Envoi…" : "Envoyer"}</button>}
        <a href={mailto} className={prep.direct ? "btn" : "btn-primaire"} onClick={() => noter("messagerie")}>Ouvrir dans ma messagerie</a>
        <button type="button" className="btn" onClick={() => noter("manuel")}>Relancé par téléphone / courrier</button>
        <button type="button" className="btn" onClick={() => setPrep(null)}>Annuler</button>
        {etat.erreur && <span className="text-sm text-danger" role="alert">{etat.erreur}</span>}
        {!etat.erreur && message && <span className="text-sm text-discret" role="status">{message}</span>}
      </div>
    </form>
  );
}
