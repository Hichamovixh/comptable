import "server-only";

export type InfosEntreprise = {
  raison_sociale: string;
  siren: string;
  forme: string;
  adresse: string;
  code_postal: string;
  ville: string;
  code_ape: string;
  tva_intra: string;
};

const FORMES: Record<string, string> = {
  "1000": "EI",
  "5498": "EURL",
  "5499": "SARL",
  "5710": "SAS",
  "5720": "SASU",
  "5599": "SA",
  "5485": "SELARL",
  "5785": "SELAS",
};

/** Clé TVA intracom française : (12 + 3 × (SIREN mod 97)) mod 97. */
export function tvaIntra(siren: string): string {
  if (!/^\d{9}$/.test(siren)) return "";
  const cle = (12 + 3 * (Number(siren) % 97)) % 97;
  return `FR${String(cle).padStart(2, "0")}${siren}`;
}

/** Contrôle de Luhn du SIREN (détecte les fautes de frappe). */
export function sirenValide(siren: string): boolean {
  if (!/^\d{9}$/.test(siren)) return false;
  let somme = 0;
  for (let i = 0; i < 9; i++) {
    let c = Number(siren[8 - i]);
    if (i % 2 === 1) {
      c *= 2;
      if (c > 9) c -= 9;
    }
    somme += c;
  }
  return somme % 10 === 0;
}

/** API publique « Recherche d'entreprises » (data.gouv, sans clé). Null si indisponible. */
export async function rechercherSiren(siren: string): Promise<InfosEntreprise | null> {
  if (!/^\d{9}$/.test(siren)) return null;
  try {
    const res = await fetch(
      `https://recherche-entreprises.api.gouv.fr/search?q=${siren}&page=1&per_page=1`,
      { signal: AbortSignal.timeout(5000), headers: { Accept: "application/json" }, cache: "no-store" },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      results?: Array<{
        siren?: string;
        nom_complet?: string;
        nom_raison_sociale?: string;
        nature_juridique?: string;
        activite_principale?: string;
        siege?: { adresse?: string; numero_voie?: string; type_voie?: string; libelle_voie?: string; code_postal?: string; libelle_commune?: string };
      }>;
    };
    const r = json.results?.find((x) => x.siren === siren);
    if (!r) return null;
    const voie = [r.siege?.numero_voie, r.siege?.type_voie, r.siege?.libelle_voie].filter(Boolean).join(" ");
    return {
      raison_sociale: r.nom_raison_sociale || r.nom_complet || "",
      siren,
      forme: FORMES[r.nature_juridique ?? ""] ?? "",
      adresse: voie || (r.siege?.adresse ?? ""),
      code_postal: r.siege?.code_postal ?? "",
      ville: r.siege?.libelle_commune ?? "",
      code_ape: r.activite_principale ?? "",
      tva_intra: tvaIntra(siren),
    };
  } catch {
    return null;
  }
}
