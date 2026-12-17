/**
 * Lecture de fichiers CSV exportés d'un autre logiciel ou d'Excel (clients, catalogue, balance).
 * Module pur, utilisable dans le navigateur (aperçu) comme sur le serveur (contrôle définitif).
 */

/** Taille maximale d'un fichier importé (octets) et nombre maximal de lignes de données. */
export const TAILLE_MAX_OCTETS = 1_000_000;
export const LIGNES_MAX = 2000;

export type Encodage = "utf-8" | "utf-8-bom" | "utf-16le" | "utf-16be" | "windows-1252";
export type Separateur = ";" | "," | "\t";

export const LIBELLES_ENCODAGE: Record<Encodage, string> = {
  "utf-8": "UTF-8",
  "utf-8-bom": "UTF-8 (avec BOM)",
  "utf-16le": "UTF-16 (Excel « Texte Unicode »)",
  "utf-16be": "UTF-16 BE",
  "windows-1252": "Windows-1252 (Excel « CSV »)",
};

export const LIBELLES_SEPARATEUR: Record<Separateur, string> = {
  ";": "point-virgule",
  ",": "virgule",
  "\t": "tabulation",
};

/** Décode le fichier : BOM UTF-8 / UTF-16, sinon UTF-8 strict, sinon Windows-1252. */
export function decoderFichier(octets: Uint8Array): { texte: string; encodage: Encodage } {
  if (octets.length >= 3 && octets[0] === 0xef && octets[1] === 0xbb && octets[2] === 0xbf) {
    return { texte: new TextDecoder("utf-8").decode(octets.subarray(3)), encodage: "utf-8-bom" };
  }
  if (octets.length >= 2 && octets[0] === 0xff && octets[1] === 0xfe) {
    return { texte: new TextDecoder("utf-16le").decode(octets.subarray(2)), encodage: "utf-16le" };
  }
  if (octets.length >= 2 && octets[0] === 0xfe && octets[1] === 0xff) {
    return { texte: new TextDecoder("utf-16be").decode(octets.subarray(2)), encodage: "utf-16be" };
  }
  try {
    return { texte: new TextDecoder("utf-8", { fatal: true }).decode(octets), encodage: "utf-8" };
  } catch {
    return { texte: new TextDecoder("windows-1252").decode(octets), encodage: "windows-1252" };
  }
}

/** Nombre de champs de chaque ligne pour un séparateur donné (guillemets respectés). */
function champsParLigne(texte: string, sep: Separateur, maxLignes: number): number[] {
  const comptes: number[] = [];
  let n = 1;
  let guillemets = false;
  let contenu = false;
  for (let i = 0; i < texte.length && comptes.length < maxLignes; i++) {
    const c = texte[i];
    if (c === '"') {
      if (guillemets && texte[i + 1] === '"') i++;
      else guillemets = !guillemets;
      contenu = true;
    } else if (!guillemets && c === sep) {
      n++;
      contenu = true;
    } else if (!guillemets && (c === "\n" || c === "\r")) {
      if (c === "\r" && texte[i + 1] === "\n") i++;
      if (contenu) comptes.push(n);
      n = 1;
      contenu = false;
    } else if (c.trim() !== "") contenu = true;
  }
  if (contenu && comptes.length < maxLignes) comptes.push(n);
  return comptes;
}

/**
 * Séparateur le plus probable parmi « ; », « , » et tabulation : celui qui découpe les premières lignes
 * en un nombre de colonnes à la fois élevé et régulier (la virgule décimale française ne trompe pas la détection).
 */
export function detecterSeparateur(texte: string): Separateur {
  const candidats: Separateur[] = [";", "\t", ","];
  let meilleur: Separateur = ";";
  let meilleurScore = -1;
  for (const sep of candidats) {
    const comptes = champsParLigne(texte, sep, 20);
    if (comptes.length === 0) continue;
    const frequences = new Map<number, number>();
    for (const c of comptes) frequences.set(c, (frequences.get(c) ?? 0) + 1);
    // Nombre de colonnes le plus fréquent et part des lignes qui le respectent
    const [colonnes, occurrences] = [...frequences.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
    if (colonnes < 2) continue;
    const score = (occurrences / comptes.length) * 100 + Math.min(colonnes, 30);
    if (score > meilleurScore) {
      meilleurScore = score;
      meilleur = sep;
    }
  }
  return meilleur;
}

/** Découpe CSV (RFC 4180 : guillemets, guillemets doublés, retours à la ligne dans un champ). Lignes vides retirées. */
export function decouperCsv(texte: string, sep: Separateur): string[][] {
  const lignes: string[][] = [];
  let ligne: string[] = [];
  let champ = "";
  let guillemets = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (guillemets) {
      if (c === '"' && texte[i + 1] === '"') {
        champ += '"';
        i++;
      } else if (c === '"') guillemets = false;
      else champ += c;
    } else if (c === '"') guillemets = true;
    else if (c === sep) {
      ligne.push(champ);
      champ = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && texte[i + 1] === "\n") i++;
      ligne.push(champ);
      if (ligne.some((x) => x.trim() !== "")) lignes.push(ligne);
      ligne = [];
      champ = "";
    } else champ += c;
  }
  ligne.push(champ);
  if (ligne.some((x) => x.trim() !== "")) lignes.push(ligne);
  return lignes.map((l) => l.map((x) => x.trim()));
}

/** 2000 → « 2 000 » (espace simple, lisible dans les messages). */
function milliers(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

export type FichierCsv = {
  encodage: Encodage;
  separateur: Separateur;
  entetes: string[];
  /** Lignes de données (sans l'en-tête), dans l'ordre du fichier. */
  lignes: string[][];
};

/** Décode, détecte le séparateur et découpe. Lève une erreur lisible si le fichier est inutilisable. */
export function lireFichierCsv(octets: Uint8Array): FichierCsv {
  if (octets.length === 0) throw new Error("Fichier vide");
  if (octets.length > TAILLE_MAX_OCTETS) {
    throw new Error(`Fichier trop volumineux (${Math.ceil(octets.length / 1024)} Ko) : 1 Mo maximum, découpez-le en plusieurs fichiers`);
  }
  const { texte, encodage } = decoderFichier(octets);
  if (texte.includes("\u0000")) throw new Error("Fichier illisible : enregistrez-le au format CSV (pas un classeur .xlsx)");
  const separateur = detecterSeparateur(texte);
  const toutes = decouperCsv(texte, separateur);
  if (toutes.length < 2) throw new Error("Aucune ligne de données : la première ligne doit contenir les titres des colonnes, les suivantes les données");
  const lignes = toutes.slice(1);
  if (lignes.length > LIGNES_MAX) {
    throw new Error(`${milliers(lignes.length)} lignes : ${milliers(LIGNES_MAX)} maximum par import, découpez le fichier`);
  }
  return { encodage, separateur, entetes: toutes[0], lignes };
}

/** Titre de colonne comparable : sans accents, minuscules, ponctuation réduite à des espaces. */
export function normaliserEntete(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/n°|no\./g, "numero ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Table de translittération partagée avec la fonction SQL public._cle_nom (migration 0022) : garder identiques.
const ACCENTS = "àâäáãåçéèêëíìîïñóòôöõúùûüýÿÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝŸ";
const SANS_ACCENTS = "aaaaaaceeeeiiiinooooouuuuyyAAAAAACEEEEIIIINOOOOOUUUUYY";

/**
 * Clé de dédoublonnage d'un nom (client) : « Société Générale S.A. » et « SOCIETE  GENERALE SA » donnent
 * la même clé. Identique à public._cle_nom() côté base.
 */
export function cleNom(s: string): string {
  let r = s.replace(/œ/g, "oe").replace(/Œ/g, "oe").replace(/æ/g, "ae").replace(/Æ/g, "ae");
  r = [...r].map((c) => {
    const i = ACCENTS.indexOf(c);
    return i >= 0 ? SANS_ACCENTS[i] : c;
  }).join("");
  return r.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** « 1 234,56 », « 1.234,56 », « 1234.56 », « 12,00 € », « (12,50) » → nombre ; null si vide ou illisible. */
export function lireNombre(brut: string): number | null {
  let s = brut.replace(/[\s  €]|EUR/gi, "").replace(/^\+/, "");
  if (!s) return null;
  let negatif = false;
  if (/^\(.*\)$/.test(s)) {
    negatif = true;
    s = s.slice(1, -1);
  }
  if (s.endsWith("-")) {
    negatif = !negatif;
    s = s.slice(0, -1);
  }
  if (s.startsWith("-")) {
    negatif = !negatif;
    s = s.slice(1);
  }
  if (!/^[0-9.,]+$/.test(s)) return null;
  const virgule = s.lastIndexOf(",");
  const point = s.lastIndexOf(".");
  if (virgule >= 0 && point >= 0) {
    s = virgule > point ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (virgule >= 0) {
    s = (s.match(/,/g) ?? []).length > 1 ? s.replace(/,/g, "") : s.replace(",", ".");
  } else if (point >= 0 && (s.match(/\./g) ?? []).length > 1) {
    s = s.replace(/\./g, "");
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.round((negatif ? -n : n) * 100) / 100;
}

/** Description d'une colonne attendue : `synonymes` par ordre de priorité (titres normalisés). */
export type ChampImport = {
  cle: string;
  libelle: string;
  obligatoire?: boolean;
  aide?: string;
  synonymes: string[];
};

/** Index de colonne par champ (-1 : non importé). */
export type Correspondance = Record<string, number>;

/**
 * Correspondance proposée automatiquement : titre identique à un synonyme, puis titre qui commence par
 * ou contient un synonyme. Une colonne ne sert qu'à un seul champ ; les meilleurs scores sont servis d'abord.
 */
export function proposerCorrespondance(entetes: string[], champs: ChampImport[]): Correspondance {
  const titres = entetes.map(normaliserEntete);
  const candidats: { champ: string; colonne: number; score: number }[] = [];
  champs.forEach((champ, ordreChamp) => {
    titres.forEach((titre, colonne) => {
      if (!titre) return;
      champ.synonymes.forEach((syn, rang) => {
        const mots = titre.split(" ");
        let base = 0;
        if (titre === syn) base = 300;
        else if (titre.startsWith(`${syn} `) || titre.endsWith(` ${syn}`)) base = 200;
        else if (syn.includes(" ") ? titre.includes(syn) : mots.includes(syn)) base = 100;
        if (base > 0) candidats.push({ champ: champ.cle, colonne, score: base - rang * 2 - ordreChamp * 0.01 });
      });
    });
  });
  candidats.sort((a, b) => b.score - a.score);
  const resultat: Correspondance = Object.fromEntries(champs.map((c) => [c.cle, -1]));
  const prises = new Set<number>();
  for (const c of candidats) {
    if (resultat[c.champ] !== -1 || prises.has(c.colonne)) continue;
    resultat[c.champ] = c.colonne;
    prises.add(c.colonne);
  }
  return resultat;
}

/**
 * Correspondance reçue d'un formulaire (JSON) : champs connus seulement, index dans les bornes,
 * une colonne par champ. Lève une erreur si un champ obligatoire n'est pas relié.
 */
export function lireCorrespondance(json: string, champs: ChampImport[], nbColonnes: number): Correspondance {
  let brut: unknown;
  try {
    brut = JSON.parse(json);
  } catch {
    throw new Error("Correspondance des colonnes illisible : rechargez la page");
  }
  if (!brut || typeof brut !== "object" || Array.isArray(brut)) throw new Error("Correspondance des colonnes illisible");
  const source = brut as Record<string, unknown>;
  const resultat: Correspondance = {};
  const prises = new Set<number>();
  for (const champ of champs) {
    const v = source[champ.cle];
    const index = typeof v === "number" && Number.isInteger(v) && v >= 0 && v < nbColonnes ? v : -1;
    if (index >= 0 && prises.has(index)) throw new Error(`La colonne « ${index + 1} » est reliée à deux champs`);
    if (index >= 0) prises.add(index);
    resultat[champ.cle] = index;
  }
  const manquant = champs.find((c) => c.obligatoire && resultat[c.cle] < 0);
  if (manquant) throw new Error(`Choisissez la colonne du champ obligatoire « ${manquant.libelle} »`);
  return resultat;
}

/** Valeur d'un champ pour une ligne ("" si la colonne n'est pas reliée ou absente). */
export function valeur(ligne: string[], correspondance: Correspondance, cle: string): string {
  const i = correspondance[cle] ?? -1;
  return i >= 0 ? (ligne[i] ?? "").trim() : "";
}

/** Résultat de l'analyse d'une ligne (aperçu et contrôle serveur). `ligne` = numéro dans le fichier (en-tête = 1). */
export type LigneAnalysee<T> = {
  ligne: number;
  valeurs: T;
  erreurs: string[];
  avertissements: string[];
  /** Doublon d'une ligne précédente du fichier : ignorée. */
  doublonFichier?: number;
  /** Doublon d'un élément déjà enregistré : ignoré ou mis à jour selon le choix. */
  doublonExistant?: string;
};

/** Lignes retenues pour l'import : sans erreur et pas en double dans le fichier. */
export function lignesImportables<T>(analyse: LigneAnalysee<T>[]): LigneAnalysee<T>[] {
  return analyse.filter((l) => l.erreurs.length === 0 && l.doublonFichier === undefined);
}

/**
 * Vrai si la valeur serait interprétée comme une formule par un tableur (injection de formule) : elle commence
 * par « = » ou « @ », ou par « + » / « - » suivis d'autre chose qu'un nombre ou un numéro de téléphone.
 * Même règle que public._formule_tableur() (migration 0023) : la valeur est refusée à l'import.
 */
export function formuleTableur(v: string): boolean {
  const s = v.replace(/^\s+/, "");
  if (/^[=@]/.test(s)) return true;
  return /^[+-]/.test(s) && !/^[+-][0-9 .,()/+-]*$/.test(s);
}

/** Message d'erreur d'une valeur refusée par formuleTableur(). */
export function erreurFormule(champ: string, v: string): string {
  return `${champ} « ${v.slice(0, 40)} » refusé : une valeur ne peut pas commencer par =, +, - ou @ (formule de tableur)`;
}

/** Contrôle de Luhn du SIREN (même règle que l'onboarding). */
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
