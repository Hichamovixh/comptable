import { LIBELLE_REGIME, type RegimeClient } from "@/lib/tva-internationale";
import type { Client } from "@/lib/types";

export function ChampsClient({ c }: { c?: Client }) {
  const champs: [keyof Client, string][] = [
    ["nom", "Nom / raison sociale"],
    ["siren", "SIREN"],
    ["tva_intra", "N° TVA intracom."],
    ["adresse", "Adresse"],
    ["code_postal", "Code postal"],
    ["ville", "Ville"],
    ["pays", "Pays"],
    ["email", "Email"],
    ["telephone", "Téléphone"],
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      {champs.map(([cle, label]) => (
        <div key={cle}>
          <label className="etiquette" htmlFor={cle}>{label}</label>
          <input
            id={cle}
            name={cle}
            defaultValue={String(c?.[cle] ?? (cle === "pays" ? "France" : ""))}
            required={cle === "nom"}
            className="champ"
          />
        </div>
      ))}
      <div className="sm:col-span-2">
        <label className="etiquette" htmlFor="regime_tva">Régime de TVA (selon le pays)</label>
        <select id="regime_tva" name="regime_tva" defaultValue={c?.regime_tva ?? ""} className="champ">
          <option value="">Automatique d'après le pays</option>
          {(Object.keys(LIBELLE_REGIME) as RegimeClient[]).map((r) => <option key={r} value={r}>{LIBELLE_REGIME[r]}</option>)}
        </select>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="est_professionnel" defaultChecked={c?.est_professionnel ?? true} />
        Client professionnel
      </label>
    </div>
  );
}
