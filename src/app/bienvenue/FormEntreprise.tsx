"use client";

import { useActionState, useState, useTransition } from "react";
import { chercherEntreprise, creerEntreprise } from "./actions";

const VIDE = { raison_sociale: "", siren: "", forme: "SASU", adresse: "", code_postal: "", ville: "", code_ape: "", tva_intra: "" };
type Champs = typeof VIDE;

export function FormEntreprise() {
  const [champs, setChamps] = useState<Champs>(VIDE);
  const [message, setMessage] = useState("");
  const [recherche, demarrer] = useTransition();
  const [etat, envoyer, enCours] = useActionState(creerEntreprise, {});

  function maj(cle: keyof Champs, v: string) {
    setChamps((c) => ({ ...c, [cle]: v }));
  }

  function chercher() {
    setMessage("");
    demarrer(async () => {
      const r = await chercherEntreprise(champs.siren);
      if ("erreur" in r) setMessage(r.erreur);
      else {
        setChamps({ ...r, forme: r.forme || champs.forme });
        setMessage(`Trouvé : ${r.raison_sociale}`);
      }
    });
  }

  const libelles: [keyof Champs, string][] = [
    ["raison_sociale", "Raison sociale"],
    ["forme", "Forme juridique"],
    ["adresse", "Adresse du siège"],
    ["code_postal", "Code postal"],
    ["ville", "Ville"],
    ["code_ape", "Code APE"],
    ["tva_intra", "N° TVA intracom."],
  ];

  return (
    <form action={envoyer} className="carte space-y-3">
      <div>
        <label className="etiquette" htmlFor="siren">SIREN</label>
        <div className="flex gap-2">
          <input
            id="siren"
            name="siren"
            inputMode="numeric"
            maxLength={11}
            value={champs.siren}
            onChange={(e) => maj("siren", e.target.value)}
            className="champ"
            required
          />
          <button type="button" className="btn shrink-0" onClick={chercher} disabled={recherche}>
            {recherche ? "…" : "Pré-remplir"}
          </button>
        </div>
        {message && <p className="mt-1 text-xs text-discret">{message}</p>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {libelles.map(([cle, label]) => (
          <div key={cle} className={cle === "raison_sociale" || cle === "adresse" ? "sm:col-span-2" : ""}>
            <label className="etiquette" htmlFor={cle}>{label}</label>
            {cle === "forme" ? (
              <select id={cle} name={cle} value={champs.forme} onChange={(e) => maj("forme", e.target.value)} className="champ">
                {["SASU", "SAS", "EURL", "SARL", "EI", "SA", "SELARL", "SELAS"].map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            ) : (
              <input id={cle} name={cle} value={champs[cle]} onChange={(e) => maj(cle, e.target.value)} className="champ" required={cle === "raison_sociale"} />
            )}
          </div>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <button type="submit" className="btn-primaire" disabled={enCours}>{enCours ? "…" : "Créer l'entreprise"}</button>
        {etat.erreur && <p className="text-sm text-danger" role="alert">{etat.erreur}</p>}
      </div>
    </form>
  );
}
