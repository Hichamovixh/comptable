"use client";

import { useId } from "react";
import { calculerTotaux } from "@/lib/calc";
import { eur } from "@/lib/format";
import { TAUX_TVA, type Ligne, type TauxTva } from "@/lib/types";
import { LIBELLE_REGIME, type RegimeClient } from "@/lib/tva-internationale";
import { useDocument, type LigneEdition } from "./DocumentContexte";

export type Article = { designation: string; unite: string; prix_unitaire_ht: number; taux_tva: number };

function nombre(s: string): number {
  const n = Number(s.replace(",", ".").replace(/\s/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export function EditeurLignes({ articles = [] }: { articles?: Article[] }) {
  const { lignes, setLignes, nouvelleLigne, franchise: enFranchise, regime } = useDocument();
  const horsFrance = regime !== "france";
  const franchise = enFranchise || horsFrance; // TVA à 0 % imposée
  const idListe = useId();
  const parDesignation = new Map(articles.map((a) => [a.designation.trim().toLowerCase(), a]));

  const normalisees: Ligne[] = lignes.map((l) => ({
    designation: l.designation.trim(),
    quantite: nombre(l.quantite),
    unite: l.unite,
    prix_unitaire_ht: nombre(l.prix),
    taux_tva: franchise ? 0 : l.taux,
  }));
  const totaux = calculerTotaux(normalisees);

  function maj(cle: number, patch: Partial<LigneEdition>) {
    setLignes((ls) => ls.map((l) => (l.cle === cle ? { ...l, ...patch } : l)));
  }

  /** Choix d'une prestation du catalogue : complète unité, prix et TVA. */
  function saisirDesignation(l: LigneEdition, valeur: string) {
    const a = parDesignation.get(valeur.trim().toLowerCase());
    if (a && !l.prix) {
      maj(l.cle, { designation: valeur, unite: a.unite, prix: String(a.prix_unitaire_ht), taux: (enFranchise ? 0 : a.taux_tva) as TauxTva });
    } else maj(l.cle, { designation: valeur });
  }

  function deplacer(i: number, sens: -1 | 1) {
    setLignes((ls) => {
      const j = i + sens;
      if (j < 0 || j >= ls.length) return ls;
      const copie = [...ls];
      [copie[i], copie[j]] = [copie[j], copie[i]];
      return copie;
    });
  }

  return (
    <div className="space-y-2">
      <input type="hidden" name="lignes" value={JSON.stringify(normalisees)} />
      <datalist id={idListe}>
        {articles.map((a) => (
          <option key={a.designation} value={a.designation}>{`${eur(a.prix_unitaire_ht)} / ${a.unite || "unité"}`}</option>
        ))}
      </datalist>
      {horsFrance && !enFranchise && (
        <p className="rounded-md border border-accent/40 p-2 text-xs">
          {LIBELLE_REGIME[regime as RegimeClient]} : TVA à 0 % et mention légale ajoutée automatiquement sur la facture.
          {regime.startsWith("ue_") && " Pensez à la déclaration européenne (DES / état récapitulatif) et vérifiez le n° de TVA du client."}
        </p>
      )}
      {articles.length > 0 && (
        <p className="text-xs text-discret">Tapez les premières lettres : vos prestations déjà facturées sont proposées avec leur prix.</p>
      )}
      <div className="overflow-x-auto">
        <table className="tableau min-w-[680px]">
          <thead>
            <tr>
              <th>Désignation</th>
              <th className="w-20">Qté</th>
              <th className="w-20">Unité</th>
              <th className="w-28">PU HT</th>
              {!franchise && <th className="w-24">TVA</th>}
              <th className="w-28 num">Total HT</th>
              <th className="w-20"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {lignes.map((l, i) => (
              <tr key={l.cle}>
                <td>
                  <input
                    className="champ"
                    list={idListe}
                    value={l.designation}
                    onChange={(e) => saisirDesignation(l, e.target.value)}
                    placeholder="Ex. : Journée de conseil"
                    aria-label={`Désignation, ligne ${i + 1}`}
                    required
                  />
                </td>
                <td>
                  <input className="champ" inputMode="decimal" value={l.quantite} onChange={(e) => maj(l.cle, { quantite: e.target.value })} aria-label={`Quantité, ligne ${i + 1}`} required />
                </td>
                <td>
                  <input className="champ" value={l.unite} onChange={(e) => maj(l.cle, { unite: e.target.value })} placeholder="j, h, u…" aria-label={`Unité, ligne ${i + 1}`} />
                </td>
                <td>
                  <input className="champ" inputMode="decimal" value={l.prix} onChange={(e) => maj(l.cle, { prix: e.target.value })} aria-label={`Prix unitaire HT, ligne ${i + 1}`} required />
                </td>
                {!franchise && (
                  <td>
                    <select className="champ" value={l.taux} onChange={(e) => maj(l.cle, { taux: Number(e.target.value) as TauxTva })} aria-label={`Taux de TVA, ligne ${i + 1}`}>
                      {TAUX_TVA.map((t) => <option key={t} value={t}>{t} %</option>)}
                    </select>
                  </td>
                )}
                <td className="num pt-3">{eur(nombre(l.quantite) * nombre(l.prix))}</td>
                <td className="whitespace-nowrap">
                  <button type="button" className="btn px-1.5" aria-label={`Monter la ligne ${i + 1}`} disabled={i === 0} onClick={() => deplacer(i, -1)}>↑</button>
                  <button
                    type="button"
                    className="btn ml-1 px-1.5"
                    aria-label={`Supprimer la ligne ${i + 1}`}
                    disabled={lignes.length === 1}
                    onClick={() => setLignes((ls) => ls.filter((x) => x.cle !== l.cle))}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <button type="button" className="btn" onClick={() => setLignes((ls) => [...ls, nouvelleLigne()])}>
          + Ajouter une ligne
        </button>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
          <dt className="text-discret">Total HT</dt>
          <dd className="num">{eur(totaux.total_ht)}</dd>
          {totaux.ventilation.filter((v) => v.taux > 0).map((v) => (
            <div key={v.taux} className="contents">
              <dt className="text-discret">TVA {v.taux} %</dt>
              <dd className="num">{eur(v.tva)}</dd>
            </div>
          ))}
          <dt className="font-semibold">{franchise ? "Total" : "Total TTC"}</dt>
          <dd className="num font-semibold">{eur(totaux.total_ttc)}</dd>
        </dl>
      </div>
    </div>
  );
}
