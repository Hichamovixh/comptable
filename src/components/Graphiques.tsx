import { eur } from "@/lib/format";

const MOIS_COURTS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

function arrondiEchelle(max: number): number {
  if (max <= 0) return 1000;
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((v) => v >= max) ?? max;
}

const kEur = (n: number) => (Math.abs(n) >= 1000 ? `${(n / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} k€` : `${Math.round(n)} €`);

/** Barres groupées : chiffre d'affaires HT par mois, année en cours vs précédente. */
export function GraphiqueCA({ mois, actuel, precedent }: { mois: string[]; actuel: number[]; precedent: number[] }) {
  const L = 720, H = 220, g = 44, b = 24, h = 10;
  const max = arrondiEchelle(Math.max(...actuel, ...precedent, 0));
  const larg = (L - g - 8) / mois.length;
  const y = (v: number) => H - b - (Math.max(v, 0) / max) * (H - b - h);
  return (
    <figure>
      <svg viewBox={`0 0 ${L} ${H}`} className="h-auto w-full" role="img" aria-label="Chiffre d'affaires HT par mois, comparé à l'année précédente">
        {[0, 0.5, 1].map((k) => (
          <g key={k}>
            <line x1={g} x2={L - 4} y1={y(max * k)} y2={y(max * k)} className="stroke-bord" strokeWidth={1} />
            <text x={g - 6} y={y(max * k) + 4} textAnchor="end" className="fill-discret text-[11px]">{kEur(max * k)}</text>
          </g>
        ))}
        {mois.map((m, i) => {
          const x = g + i * larg;
          const w = Math.max(4, (larg - 10) / 2);
          return (
            <g key={m}>
              <rect x={x + 4} y={y(precedent[i])} width={w} height={H - b - y(precedent[i])} rx={2} className="fill-bord">
                <title>{`${MOIS_COURTS[Number(m.slice(5, 7)) - 1]} N-1 : ${eur(precedent[i])}`}</title>
              </rect>
              <rect x={x + 4 + w + 2} y={y(actuel[i])} width={w} height={H - b - y(actuel[i])} rx={2} className="fill-accent">
                <title>{`${MOIS_COURTS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)} : ${eur(actuel[i])}`}</title>
              </rect>
              <text x={x + larg / 2} y={H - 6} textAnchor="middle" className="fill-discret text-[11px]">{MOIS_COURTS[Number(m.slice(5, 7)) - 1]}</text>
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-1 flex gap-4 text-xs text-discret">
        <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-accent" />12 derniers mois</span>
        <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-bord" />Même mois, année précédente</span>
      </figcaption>
    </figure>
  );
}

/** Courbe du solde projeté ; zone sous zéro signalée. */
export function GraphiqueTresorerie({ points }: { points: { date: string; solde: number }[] }) {
  const L = 720, H = 220, g = 56, b = 24, h = 12;
  const valeurs = points.map((p) => p.solde);
  const maxV = Math.max(...valeurs, 0), minV = Math.min(...valeurs, 0);
  const etendue = Math.max(maxV - minV, 1);
  const haut = maxV + etendue * 0.1, bas = minV - (minV < 0 ? etendue * 0.1 : 0);
  const x = (i: number) => g + (i / Math.max(points.length - 1, 1)) * (L - g - 8);
  const y = (v: number) => h + ((haut - v) / (haut - bas)) * (H - b - h);
  const ligne = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.solde).toFixed(1)}`).join(" ");
  const aire = `${ligne} L${x(points.length - 1).toFixed(1)} ${y(0).toFixed(1)} L${x(0).toFixed(1)} ${y(0).toFixed(1)} Z`;
  const negatif = minV < 0;
  return (
    <svg viewBox={`0 0 ${L} ${H}`} className="h-auto w-full" role="img" aria-label="Solde de trésorerie projeté semaine par semaine">
      <path d={aire} className={negatif ? "fill-danger/10" : "fill-accent/10"} />
      <line x1={g} x2={L - 4} y1={y(0)} y2={y(0)} className="stroke-discret" strokeDasharray="4 4" strokeWidth={1} />
      <text x={g - 6} y={y(0) + 4} textAnchor="end" className="fill-discret text-[11px]">0 €</text>
      <text x={g - 6} y={y(maxV) + 4} textAnchor="end" className="fill-discret text-[11px]">{kEur(maxV)}</text>
      {negatif && <text x={g - 6} y={y(minV) + 4} textAnchor="end" className="fill-danger text-[11px]">{kEur(minV)}</text>}
      <path d={ligne} fill="none" className={negatif ? "stroke-danger" : "stroke-accent"} strokeWidth={2.5} strokeLinejoin="round" />
      {points.map((p, i) => (
        <circle key={p.date} cx={x(i)} cy={y(p.solde)} r={3.5} className={p.solde < 0 ? "fill-danger" : "fill-accent"}>
          <title>{`Semaine du ${p.date.split("-").reverse().join("/")} : ${eur(p.solde)}`}</title>
        </circle>
      ))}
      {points.filter((_, i) => i % 4 === 0 || i === points.length - 1).map((p) => (
        <text key={p.date} x={x(points.indexOf(p))} y={H - 6} textAnchor={points.indexOf(p) === points.length - 1 ? "end" : points.indexOf(p) === 0 ? "start" : "middle"} className="fill-discret text-[11px]">
          {p.date.slice(8, 10)}/{p.date.slice(5, 7)}
        </text>
      ))}
    </svg>
  );
}
