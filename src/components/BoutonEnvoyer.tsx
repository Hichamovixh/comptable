"use client";

import { useActionState, useState, useTransition } from "react";
import { envoyerDirect, noterEnvoi, preparerEnvoi, type PreparationEnvoi } from "@/app/(app)/documents/envoi";
import type { EtatAction } from "@/lib/types";

type Props = { type: "devis" | "facture"; id: string; libelle?: string };

export function BoutonEnvoyer({ type, id, libelle = "Envoyer" }: Props) {
  const [prep, setPrep] = useState<PreparationEnvoi | null>(null);
  const [erreur, setErreur] = useState("");
  const [copie, setCopie] = useState(false);
  const [a, setA] = useState("");
  const [sujet, setSujet] = useState("");
  const [corps, setCorps] = useState("");
  const [enCours, demarrer] = useTransition();
  const action = async (e: EtatAction, fd: FormData): Promise<EtatAction> =>
    prep ? envoyerDirect(type, id, prep.jeton, e, fd) : { erreur: "Préparation manquante" };
  const [etat, envoyer, envoiEnCours] = useActionState(action, {});

  function ouvrir() {
    setErreur("");
    demarrer(async () => {
      const r = await preparerEnvoi(type, id);
      if ("erreur" in r) setErreur(r.erreur);
      else {
        setPrep(r);
        setA(r.destinataire);
        setSujet(r.sujet);
        setCorps(r.corps);
      }
    });
  }

  async function copier() {
    if (!prep) return;
    try {
      await navigator.clipboard.writeText(prep.lien);
      setCopie(true);
      setTimeout(() => setCopie(false), 2000);
    } catch {
      setErreur("Copie impossible : sélectionnez le lien à la main.");
    }
  }

  if (!prep) {
    return (
      <div className="inline-flex flex-col">
        <button type="button" className="btn-primaire" onClick={ouvrir} disabled={enCours}>
          {enCours ? "…" : `✉ ${libelle}`}
        </button>
        {erreur && <span className="mt-1 text-xs text-danger">{erreur}</span>}
      </div>
    );
  }

  const mailto = `mailto:${encodeURIComponent(a)}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(corps)}`;
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`${sujet}\n${prep.lien}`)}`;

  return (
    <div className="carte w-full space-y-3 border-accent">
      <div className="flex items-center justify-between">
        <h2 className="font-medium">Envoyer {type === "devis" ? "le devis" : "la facture"}</h2>
        <button type="button" className="btn px-2" onClick={() => setPrep(null)} aria-label="Fermer">×</button>
      </div>
      <div>
        <p className="etiquette">Lien sécurisé (sans compte pour votre client)</p>
        <div className="flex gap-2">
          <input readOnly value={prep.lien} className="champ font-mono text-xs" onFocus={(e) => e.currentTarget.select()} aria-label="Lien" />
          <button type="button" className="btn shrink-0" onClick={copier}>{copie ? "Copié ✓" : "Copier"}</button>
        </div>
      </div>
      <form action={envoyer} className="space-y-2">
        <input name="a" type="email" value={a} onChange={(e) => setA(e.target.value)} className="champ" placeholder="Email du client" aria-label="Destinataire" required />
        <input name="sujet" value={sujet} onChange={(e) => setSujet(e.target.value)} className="champ" aria-label="Objet" required />
        <textarea name="corps" value={corps} onChange={(e) => setCorps(e.target.value)} rows={9} className="champ" aria-label="Message" required />
        <div className="flex flex-wrap items-center gap-2">
          {prep.direct && (
            <button type="submit" className="btn-primaire" disabled={envoiEnCours}>
              {envoiEnCours ? "Envoi…" : type === "facture" ? "Envoyer avec le PDF" : "Envoyer"}
            </button>
          )}
          <a href={mailto} className={prep.direct ? "btn" : "btn-primaire"} onClick={() => void noterEnvoi(prep.jeton, a)}>
            Ouvrir dans ma messagerie
          </a>
          <a href={whatsapp} target="_blank" rel="noreferrer" className="btn" onClick={() => void noterEnvoi(prep.jeton, "WhatsApp")}>
            WhatsApp
          </a>
          {etat.erreur && <span className="text-sm text-danger">{etat.erreur}</span>}
          {etat.ok && <span className="text-sm text-succes">{etat.ok}</span>}
        </div>
        {!prep.direct && (
          <p className="text-xs text-discret">Votre messagerie s'ouvre avec le message prêt : vérifiez puis envoyez.</p>
        )}
      </form>
    </div>
  );
}
