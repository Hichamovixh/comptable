"use client";

import { useMemo, useState } from "react";
import { eur } from "@/lib/format";
import { HYPOTHESES_2026, meilleureRepartition, simuler, type Hypotheses } from "@/lib/simulateur";

const pct = (n: number) => `${(n * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;

function Champ({ label, valeur, onChange, suffixe, step = 1 }: { label: string; valeur: number; onChange: (n: number) => void; suffixe: string; step?: number }) {
  return (
    <label className="block text-sm">
      <span className="etiquette">{label}</span>
      <span className="flex items-center gap-1">
        <input type="number" step={step} value={Number.isFinite(valeur) ? valeur : 0} onChange={(e) => onChange(Number(e.target.value))} className="champ" />
        <span className="text-discret">{suffixe}</span>
      </span>
    </label>
  );
}

export function Simulateur({ beneficeInitial }: { beneficeInitial: number }) {
  const [benefice, setBenefice] = useState(Math.max(0, Math.round(beneficeInitial)) || 60000);
  const [partSalaire, setPartSalaire] = useState(30);
  const [h, setH] = useState<Hypotheses>(HYPOTHESES_2026);
  const maj = (k: keyof Hypotheses) => (v: number | boolean) => setH((x) => ({ ...x, [k]: v }));

  const r = useMemo(() => simuler(benefice, (benefice * partSalaire) / 100, h), [benefice, partSalaire, h]);
  const best = useMemo(() => meilleureRepartition(benefice, h), [benefice, h]);
  const scenarios = useMemo(() => [0, 20, 40, 60, 80, 100].map((k) => ({ k, r: simuler(benefice, (benefice * k) / 100, h) })), [benefice, h]);
  const partBest = benefice > 0 ? Math.round((best.coutSalaire / benefice) * 100) : 0;

  return (
    <div className="space-y-4">
      <div className="carte grid gap-4 sm:grid-cols-2">
        <Champ label="Bénéfice avant votre rémunération et avant IS (annuel)" valeur={benefice} onChange={setBenefice} suffixe="€" step={1000} />
        <label className="block text-sm">
          <span className="etiquette">Part versée en salaire : {partSalaire} % ({eur((benefice * partSalaire) / 100)} de coût total)</span>
          <input type="range" min={0} max={100} value={partSalaire} onChange={(e) => setPartSalaire(Number(e.target.value))} className="mt-2 w-full accent-[var(--accent)]" aria-label="Part en salaire" />
          <span className="flex justify-between text-xs text-discret"><span>100 % dividendes</span><span>100 % salaire</span></span>
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <div className="carte"><p className="etiquette">Salaire net</p><p className="text-xl font-semibold tabular-nums">{eur(r.netSalaire)}</p><p className="text-xs text-discret">{eur(r.netSalaire / 12)} / mois · brut {eur(r.brut)}</p></div>
        <div className="carte"><p className="etiquette">Dividendes nets</p><p className="text-xl font-semibold tabular-nums">{eur(r.netDividendes)}</p><p className="text-xs text-discret">bruts {eur(r.dividendesBruts)} − PFU {pct(h.pfu)}</p></div>
        <div className="carte border-accent"><p className="etiquette">Revenu disponible (après impôts)</p><p className="text-2xl font-semibold tabular-nums text-accent">{eur(r.enPoche)}</p><p className="text-xs text-discret">{eur(r.enPoche / 12)} / mois</p></div>
        <div className="carte"><p className="etiquette">Prélèvements totaux</p><p className="text-xl font-semibold tabular-nums">{eur(r.prelevementsTotaux)}</p><p className="text-xs text-discret">{pct(r.tauxGlobal)} du bénéfice</p></div>
      </div>

      <div className="carte text-sm">
        <p>
          <strong>Répartition qui maximise votre revenu disponible</strong> avec ces hypothèses : environ <strong>{partBest} % en salaire</strong>{" "}
          ({eur(best.netSalaire)} net) et le reste en dividendes ({eur(best.netDividendes)} net), soit <strong>{eur(best.enPoche)}</strong> disponibles.
        </p>
        {partBest === 0 && (
          <p className="mt-2 text-danger">
            Sans aucun salaire, vous ne validez aucun trimestre de retraite et n'avez ni indemnités journalières ni prévoyance.
            Beaucoup de dirigeants gardent un petit salaire pour ces droits, même s'il coûte un peu plus cher.
          </p>
        )}
        <button type="button" className="btn mt-2" onClick={() => setPartSalaire(partBest)}>Appliquer cette répartition</button>
      </div>

      <section className="carte overflow-x-auto">
        <h2 className="mb-2 font-medium">Comparaison</h2>
        <table className="tableau">
          <thead><tr><th>Salaire</th><th className="num">Coût salaire</th><th className="num">Cotisations</th><th className="num">IR salaire</th><th className="num">IS</th><th className="num">Prél. dividendes</th><th className="num">Disponible</th></tr></thead>
          <tbody>
            {scenarios.map(({ k, r: s }) => (
              <tr key={k} className={s.enPoche === Math.max(...scenarios.map((x) => x.r.enPoche)) ? "font-semibold" : ""}>
                <td>{k} %</td>
                <td className="num">{eur(s.coutSalaire)}</td>
                <td className="num">{eur(s.cotisations)}</td>
                <td className="num">{eur(s.irSalaire)}</td>
                <td className="num">{eur(s.impotSocietes)}</td>
                <td className="num">{eur(s.prelevementsDividendes)}</td>
                <td className="num">{eur(s.enPoche)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <details className="carte text-sm">
        <summary className="cursor-pointer font-medium">Hypothèses (modifiables)</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Champ label="Cotisations salariales (% du brut)" valeur={Math.round(h.tauxSalarial * 1000) / 10} onChange={(v) => maj("tauxSalarial")(v / 100)} suffixe="%" step={0.5} />
          <Champ label="Cotisations patronales (% du brut)" valeur={Math.round(h.tauxPatronal * 1000) / 10} onChange={(v) => maj("tauxPatronal")(v / 100)} suffixe="%" step={0.5} />
          <Champ label="Prélèvement forfaitaire unique" valeur={Math.round(h.pfu * 1000) / 10} onChange={(v) => maj("pfu")(v / 100)} suffixe="%" step={0.1} />
          <label className="block text-sm">
            <span className="etiquette">Tranche marginale d'impôt du foyer</span>
            <select className="champ" value={h.tmi} onChange={(e) => maj("tmi")(Number(e.target.value))}>
              {[0, 0.11, 0.3, 0.41, 0.45].map((t) => <option key={t} value={t}>{pct(t)}</option>)}
            </select>
          </label>
          <Champ label="Part du résultat distribuée" valeur={Math.round(h.partDistribuee * 100)} onChange={(v) => maj("partDistribuee")(Math.min(1, Math.max(0, v / 100)))} suffixe="%" step={5} />
          <label className="flex items-center gap-2 pt-5">
            <input type="checkbox" checked={h.isReduit} onChange={(e) => maj("isReduit")(e.target.checked)} />
            Taux réduit d'IS PME (15 % jusqu'à 42 500 €)
          </label>
        </div>
      </details>

      <div className="space-y-1 text-xs text-discret">
        <p>Estimation pédagogique, à faire valider par votre expert-comptable avant toute décision. L'impôt sur le salaire est approché par votre tranche marginale (barème réel selon votre foyer) ; les dividendes sont taxés au prélèvement forfaitaire (l'option pour le barème avec abattement de 40 % peut être plus favorable selon votre situation).</p>
        <p>Le salaire ouvre des droits (retraite, prévoyance, indemnités journalières) que les dividendes n'ouvrent pas : un salaire minimal permet notamment de valider des trimestres de retraite. Le président de SASU ne cotise pas à l'assurance chômage.</p>
      </div>
    </div>
  );
}
