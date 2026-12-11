"use client";

import { useEffect, useState, useTransition } from "react";
import { chercherAnnuaire, reprendreLignes } from "@/app/(app)/documents/actions";
import type { InfosEntreprise } from "@/lib/siren";
import type { Client } from "@/lib/types";
import { useDocument } from "./DocumentContexte";

const NOUVEAU = "__nouveau";
const VIDE = { nom: "", siren: "", tva_intra: "", adresse: "", code_postal: "", ville: "", pays: "France", email: "" };
type Champs = typeof VIDE;

export function ChoixClient({ clients, valeur }: { clients: Client[]; valeur?: string }) {
  const { remplacer, setRegime } = useDocument();
  const [choix, setChoix] = useState<string>(valeur ?? (clients.length ? "" : NOUVEAU));
  const [champs, setChamps] = useState<Champs>(VIDE);
  const [particulier, setParticulier] = useState(false);
  const [recherche, setRecherche] = useState("");
  const [resultats, setResultats] = useState<InfosEntreprise[] | null>(null);
  const [message, setMessage] = useState("");
  const [enCours, demarrer] = useTransition();

  const client = clients.find((c) => c.id === choix);
  useEffect(() => {
    setRegime(client?.regime_tva ?? "france");
  }, [client, setRegime]);

  function chercher() {
    setMessage("");
    demarrer(async () => {
      const r = await chercherAnnuaire(recherche);
      setResultats(r);
      if (!r.length) setMessage("Aucun résultat (ou annuaire indisponible) : saisissez les informations ci-dessous.");
    });
  }

  function choisir(r: InfosEntreprise) {
    setChamps({ ...champs, nom: r.raison_sociale, siren: r.siren, tva_intra: r.tva_intra, adresse: r.adresse, code_postal: r.code_postal, ville: r.ville });
    setResultats(null);
    setRecherche("");
    setParticulier(false);
  }

  function reprendre() {
    if (!client) return;
    setMessage("");
    demarrer(async () => {
      const l = await reprendreLignes(client.id);
      if (l.length) {
        remplacer(l);
        setMessage(`Lignes reprises du dernier document de ${client.nom}.`);
      } else setMessage("Aucun document précédent pour ce client.");
    });
  }

  const maj = (k: keyof Champs) => (e: React.ChangeEvent<HTMLInputElement>) => setChamps((c) => ({ ...c, [k]: e.target.value }));

  return (
    <div className="space-y-2 sm:col-span-full">
      <label className="etiquette" htmlFor="client_id">Client</label>
      <div className="flex flex-wrap gap-2">
        <select id="client_id" name="client_id" value={choix} onChange={(e) => setChoix(e.target.value)} className="champ min-w-0 flex-1" required>
          <option value="" disabled>Choisir un client…</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.nom}{c.ville ? ` — ${c.ville}` : ""}</option>)}
          <option value={NOUVEAU}>+ Nouveau client</option>
        </select>
        {client && (
          <button type="button" className="btn" onClick={reprendre} disabled={enCours} title="Recopie les lignes de la dernière facture (ou du dernier devis) de ce client">
            ↺ Reprendre le dernier
          </button>
        )}
      </div>
      {client && (
        <p className="text-xs text-discret">
          {[client.adresse, `${client.code_postal ?? ""} ${client.ville ?? ""}`.trim(), client.siren && `SIREN ${client.siren}`, client.email].filter(Boolean).join(" · ") || "Coordonnées à compléter dans la fiche client"}
        </p>
      )}

      {choix === NOUVEAU && (
        <div className="space-y-3 rounded-md border border-accent/40 p-3">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="nc_particulier" checked={particulier} onChange={(e) => setParticulier(e.target.checked)} />
            Particulier (pas d'entreprise)
          </label>
          {!particulier && (
            <div>
              <label className="etiquette" htmlFor="nc_recherche">Rechercher l'entreprise (nom, SIREN ou SIRET)</label>
              <div className="flex gap-2">
                <input
                  id="nc_recherche"
                  value={recherche}
                  onChange={(e) => setRecherche(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      chercher();
                    }
                  }}
                  className="champ"
                  placeholder="Ex. : Dupont Conseil Lyon"
                />
                <button type="button" className="btn shrink-0" onClick={chercher} disabled={enCours || recherche.trim().length < 3}>
                  {enCours ? "…" : "Rechercher"}
                </button>
              </div>
              {resultats && resultats.length > 0 && (
                <ul className="mt-2 divide-y divide-bord rounded-md border border-bord">
                  {resultats.map((r) => (
                    <li key={r.siren}>
                      <button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-fond" onClick={() => choisir(r)}>
                        <strong>{r.raison_sociale}</strong> <span className="text-discret">— {r.code_postal} {r.ville} — SIREN {r.siren}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <div className="grid gap-2 sm:grid-cols-3">
            <input name="nc_nom" value={champs.nom} onChange={maj("nom")} className="champ sm:col-span-2" placeholder={particulier ? "Nom et prénom *" : "Raison sociale *"} aria-label="Nom" required />
            <input name="nc_email" type="email" value={champs.email} onChange={maj("email")} className="champ" placeholder="Email" aria-label="Email" />
            <input name="nc_adresse" value={champs.adresse} onChange={maj("adresse")} className="champ sm:col-span-3" placeholder="Adresse" aria-label="Adresse" />
            <input name="nc_code_postal" value={champs.code_postal} onChange={maj("code_postal")} className="champ" placeholder="Code postal" aria-label="Code postal" />
            <input name="nc_ville" value={champs.ville} onChange={maj("ville")} className="champ" placeholder="Ville" aria-label="Ville" />
            <input name="nc_pays" value={champs.pays} onChange={maj("pays")} className="champ" placeholder="Pays" aria-label="Pays" />
            {!particulier && (
              <>
                <input name="nc_siren" value={champs.siren} onChange={maj("siren")} className="champ" placeholder="SIREN" aria-label="SIREN" inputMode="numeric" />
                <input name="nc_tva_intra" value={champs.tva_intra} onChange={maj("tva_intra")} className="champ sm:col-span-2" placeholder="N° TVA intracommunautaire" aria-label="TVA" />
              </>
            )}
          </div>
          <p className="text-xs text-discret">Le client sera enregistré : vous n'aurez plus à le ressaisir.</p>
        </div>
      )}
      {message && <p className="text-xs text-discret" role="status">{message}</p>}
    </div>
  );
}
