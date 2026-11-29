"use client";

import { useState } from "react";
import { calculerTotaux } from "@/lib/calc";
import { eur } from "@/lib/format";
import { TAUX_TVA, type Ligne, type TauxTva } from "@/lib/types";

type LigneEdition = { designation: string; quantite: string; unite: string; prix: string; taux: TauxTva };

function versEdition(l: Ligne): LigneEdition {
  return {
    designation: l.designation,
    quantite: String(l.quantite),
    unite: l.unite,
    prix: String(l.prix_unitaire_ht),
    taux: l.taux_tva,
  };
}

function nombre(s: string): number {
  const n = Number(s.replace(",", ".").replace(/\s/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export function EditeurLignes({ initiales, franchise }: { initiales: Ligne[]; franchise: boolean }) {
  const tauxDefaut: TauxTva = franchise ? 0 : 20;
  const [lignes, setLignes] = useState<LigneEdition[]>(
    initiales.length > 0
      ? initiales.map(versEdition)
      : [{ designation: "", quantite: "1", unite: "j", prix: "", taux: tauxDefaut }],
  );

  const normalisees: Ligne[] = lignes.map((l) => ({
    designation: l.designation,
    quantite: nombre(l.quantite),
    unite: l.unite,
    prix_unitaire_ht: nombre(l.prix),
    taux_tva: franchise ? 0 : l.taux,
  }));
  const totaux = calculerTotaux(normalisees);

  function maj(i: number, patch: Partial<LigneEdition>) {
    setLignes((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  }

  return (
    <div className="space-y-2">
      <input type="hidden" name="lignes" value={JSON.stringify(normalisees)} />
      <div className="overflow-x-auto">
        <table className="tableau min-w-[640px]">
          <thead>
            <tr>
              <th>Désignation</th>
              <th className="w-20">Qté</th>
              <th className="w-20">Unité</th>
              <th className="w-28">PU HT</th>
              <th className="w-24">TVA</th>
              <th className="w-28 num">Total HT</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {lignes.map((l, i) => (
              <tr key={i}>
                <td>
                  <textarea
                    className="champ min-h-9"
                    rows={1}
                    value={l.designation}
                    onChange={(e) => maj(i, { designation: e.target.value })}
                    required
                  />
                </td>
                <td>
                  <input className="champ" inputMode="decimal" value={l.quantite} onChange={(e) => maj(i, { quantite: e.target.value })} required />
                </td>
                <td>
                  <input className="champ" value={l.unite} onChange={(e) => maj(i, { unite: e.target.value })} />
                </td>
                <td>
                  <input className="champ" inputMode="decimal" value={l.prix} onChange={(e) => maj(i, { prix: e.target.value })} required />
                </td>
                <td>
                  <select
                    className="champ"
                    value={franchise ? 0 : l.taux}
                    disabled={franchise}
                    onChange={(e) => maj(i, { taux: Number(e.target.value) as TauxTva })}
                  >
                    {TAUX_TVA.map((t) => (
                      <option key={t} value={t}>{t} %</option>
                    ))}
                  </select>
                </td>
                <td className="num pt-3">{eur(nombre(l.quantite) * nombre(l.prix))}</td>
                <td>
                  <button
                    type="button"
                    className="btn px-2"
                    aria-label="Supprimer la ligne"
                    disabled={lignes.length === 1}
                    onClick={() => setLignes((ls) => ls.filter((_, j) => j !== i))}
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
        <button
          type="button"
          className="btn"
          onClick={() => setLignes((ls) => [...ls, { designation: "", quantite: "1", unite: "j", prix: "", taux: tauxDefaut }])}
        >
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
          <dt className="font-semibold">Total TTC</dt>
          <dd className="num font-semibold">{eur(totaux.total_ttc)}</dd>
        </dl>
      </div>
    </div>
  );
}
