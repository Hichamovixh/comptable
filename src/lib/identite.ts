/**
 * Identité visuelle et textes des documents (module pur, testé) : couleur d'accent accessible,
 * contrôle du type réel des images (signature d'octets), conditions de paiement (escompte, mode de règlement).
 * Les mêmes règles sont appliquées en base (0026_documents.sql).
 */

/** Réglages des documents d'une entreprise (table identite_documents). */
export type IdentiteDocuments = {
  logo_chemin: string | null;
  logo_largeur: number | null;
  logo_hauteur: number | null;
  logo_maj: string | null;
  couleur_accent: string | null;
  intro_devis: string;
  conclusion_devis: string;
  intro_facture: string;
  conclusion_facture: string;
  escompte_taux: number;
  escompte_jours: number;
  mode_reglement: ModeReglement;
};

/** Sans réglage : documents identiques à la présentation d'origine (noir, sans logo ni texte ajouté). */
export const IDENTITE_DEFAUT: IdentiteDocuments = {
  logo_chemin: null,
  logo_largeur: null,
  logo_hauteur: null,
  logo_maj: null,
  couleur_accent: null,
  intro_devis: "",
  conclusion_devis: "",
  intro_facture: "",
  conclusion_facture: "",
  escompte_taux: 0,
  escompte_jours: 0,
  mode_reglement: "",
};

/** Habillage transmis aux gabarits (impression, page publique, PDF, email). */
export type Habillage = {
  /** Couleur d'accent validée, ou null (noir). */
  couleur: string | null;
  /** Adresse du logo (route serveur) pour les pages HTML, ou null. */
  logoUrl: string | null;
};

export const HABILLAGE_NEUTRE: Habillage = { couleur: null, logoUrl: null };

// ---------- Couleur d'accent ----------

/** Contraste minimal exigé sur fond blanc (WCAG 2.x, texte normal). */
export const CONTRASTE_MINIMAL = 4.5;

/** Palette proposée : toutes les teintes dépassent largement 4,5:1 sur blanc (vérifié par les tests). */
export const PALETTE_ACCENT: { nom: string; hex: string }[] = [
  { nom: "Bleu nuit", hex: "#1e3a8a" },
  { nom: "Bleu", hex: "#1d4ed8" },
  { nom: "Pétrole", hex: "#0f766e" },
  { nom: "Vert sapin", hex: "#166534" },
  { nom: "Bordeaux", hex: "#9f1239" },
  { nom: "Violet", hex: "#6d28d9" },
  { nom: "Brun", hex: "#92400e" },
  { nom: "Ardoise", hex: "#334155" },
];

/** « #1E3A8A », « 1e3a8a », « #13a » → « #1e3a8a » ; null si le format est invalide. */
export function normaliserHex(saisie: string): string | null {
  const s = saisie.trim().toLowerCase().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/.test(s)) return `#${s.split("").map((c) => c + c).join("")}`;
  if (/^[0-9a-f]{6}$/.test(s)) return `#${s}`;
  return null;
}

function luminance(hex: string): number {
  const canaux = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = canaux.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Rapport de contraste avec le blanc, arrondi au centième (même calcul que contraste_sur_blanc en SQL). */
export function contrasteSurBlanc(hex: string): number {
  const h = normaliserHex(hex);
  if (!h) return 0;
  return Math.round((1.05 / (luminance(h) + 0.05)) * 100) / 100;
}

/** Couleur d'accent acceptée (format et contraste) ; lève une erreur lisible sinon. "" → null (noir). */
export function validerCouleurAccent(saisie: string): string | null {
  if (!saisie.trim()) return null;
  const h = normaliserHex(saisie);
  if (!h) throw new Error("Couleur : code hexadécimal attendu (ex. #1e3a8a)");
  const c = contrasteSurBlanc(h);
  if (c < CONTRASTE_MINIMAL) {
    throw new Error(`Couleur trop claire : contraste ${c.toFixed(2).replace(".", ",")}:1 sur fond blanc, ${CONTRASTE_MINIMAL.toString().replace(".", ",")}:1 minimum pour rester lisible`);
  }
  return h;
}

/** Couleur sûre pour un gabarit : la couleur validée, sinon la couleur par défaut fournie. */
export function couleurOu(couleur: string | null | undefined, defaut: string): string {
  if (!couleur) return defaut;
  const h = normaliserHex(couleur);
  return h && contrasteSurBlanc(h) >= CONTRASTE_MINIMAL ? h : defaut;
}

// ---------- Logo : contrôle du type réel ----------

export const TAILLE_MAX_LOGO = 2 * 1024 * 1024;
/** Dimensions maximales acceptées en entrée (protection contre les images démesurées). */
export const DIMENSION_MAX_ENTREE_LOGO = 5000;
/** Dimensions maximales du logo enregistré (ré-encodé). */
export const LARGEUR_MAX_LOGO = 1000;
export const HAUTEUR_MAX_LOGO = 400;
export const ACCEPT_LOGO = "image/png,image/jpeg";

export type TypeImage = "png" | "jpeg";

/** Type réel d'après les premiers octets (et non l'extension ni le type annoncé par le navigateur). */
export function detecterTypeImage(octets: Uint8Array): TypeImage | null {
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (octets.length >= 8 && png.every((o, i) => octets[i] === o)) return "png";
  if (octets.length >= 3 && octets[0] === 0xff && octets[1] === 0xd8 && octets[2] === 0xff) return "jpeg";
  return null;
}

/**
 * En-tête d'un PNG (IHDR) : dimensions et présence de transparence (canal alpha ou bloc tRNS).
 * null si le fichier n'est pas un PNG lisible.
 */
export function entetePng(octets: Uint8Array): { largeur: number; hauteur: number; transparence: boolean } | null {
  if (detecterTypeImage(octets) !== "png" || octets.length < 33) return null;
  const vue = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
  if (String.fromCharCode(...octets.subarray(12, 16)) !== "IHDR") return null;
  const largeur = vue.getUint32(16);
  const hauteur = vue.getUint32(20);
  const typeCouleur = octets[25];
  let transparence = typeCouleur === 4 || typeCouleur === 6;
  // Parcours des blocs jusqu'aux données : un tRNS rend une couleur transparente
  let pos = 8;
  while (!transparence && pos + 8 <= octets.length) {
    const longueur = vue.getUint32(pos);
    const type = String.fromCharCode(...octets.subarray(pos + 4, pos + 8));
    if (type === "tRNS") transparence = true;
    if (type === "IDAT" || type === "IEND") break;
    pos += 12 + longueur;
  }
  return { largeur, hauteur, transparence };
}

/** Logo utilisable tel quel dans le PDF/A : PNG sans transparence (le serveur l'a aplati à l'envoi). */
export function logoCompatiblePdfA(octets: Uint8Array): boolean {
  const e = entetePng(octets);
  return Boolean(e && !e.transparence && e.largeur > 0 && e.hauteur > 0);
}

/** Taille d'affichage d'un logo dans un cadre (proportions conservées, jamais agrandi au-delà du cadre). */
export function ajusterLogo(largeur: number, hauteur: number, cadreL: number, cadreH: number): { largeur: number; hauteur: number } {
  if (!(largeur > 0) || !(hauteur > 0)) return { largeur: 0, hauteur: 0 };
  const r = Math.min(cadreL / largeur, cadreH / hauteur);
  return { largeur: Math.round(largeur * r * 100) / 100, hauteur: Math.round(hauteur * r * 100) / 100 };
}

// ---------- Conditions de paiement ----------

export const MODES_REGLEMENT = ["", "virement", "cheque", "carte", "especes", "prelevement"] as const;
export type ModeReglement = (typeof MODES_REGLEMENT)[number];

export const LIBELLE_MODE_REGLEMENT: Record<ModeReglement, string> = {
  "": "Aucune préférence",
  virement: "virement bancaire",
  cheque: "chèque",
  carte: "carte bancaire",
  especes: "espèces",
  prelevement: "prélèvement",
};

export function modeReglementValide(v: string): ModeReglement {
  if (!(MODES_REGLEMENT as readonly string[]).includes(v)) throw new Error("Mode de règlement invalide");
  return v as ModeReglement;
}

export const MENTION_SANS_ESCOMPTE = "Pas d'escompte pour paiement anticipé.";

const nb = (n: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(n).replace(/[\u202f\u00a0]/g, " ");

/** Mention obligatoire sur l'escompte (art. L441-9 du Code de commerce) : toujours présente. */
export function mentionEscompte(taux: number | null | undefined, jours: number | null | undefined): string {
  const t = Number(taux ?? 0);
  const j = Math.round(Number(jours ?? 0));
  if (!(t > 0) || !(j > 0)) return MENTION_SANS_ESCOMPTE;
  return `Escompte de ${nb(t)} % pour paiement sous ${j} jour${j > 1 ? "s" : ""} à compter de la date de facture.`;
}

/** « Paiement à 30 jours » suivi du mode de règlement préféré s'il est précisé. */
export function conditionsPaiement(delaiJours: number, mode: string | null | undefined): string {
  const m = (MODES_REGLEMENT as readonly string[]).includes(mode ?? "") ? ((mode ?? "") as ModeReglement) : "";
  return `Paiement à ${delaiJours} jours${m ? ` par ${LIBELLE_MODE_REGLEMENT[m]}` : ""}`;
}

/** Escompte saisi : taux 0 à 20 %, délai obligatoire s'il y a un taux. */
export function validerEscompte(taux: number, jours: number): { escompte_taux: number; escompte_jours: number } {
  if (!Number.isFinite(taux) || taux < 0 || taux > 20) throw new Error("Escompte : taux entre 0 et 20 %");
  if (!Number.isFinite(jours) || jours < 0 || jours > 365) throw new Error("Escompte : délai entre 0 et 365 jours");
  const t = Math.round(taux * 100) / 100;
  const j = Math.round(jours);
  if (t > 0 && j === 0) throw new Error("Escompte : précisez le délai de paiement anticipé (en jours)");
  return { escompte_taux: t, escompte_jours: t > 0 ? j : 0 };
}

/** Lecture d'une ligne identite_documents (valeurs numériques en chaînes côté PostgREST). */
export function identiteDepuisLigne(ligne: Partial<Record<keyof IdentiteDocuments, unknown>> | null | undefined): IdentiteDocuments {
  if (!ligne) return { ...IDENTITE_DEFAUT };
  const texte = (v: unknown) => (typeof v === "string" ? v : "");
  const mode = texte(ligne.mode_reglement);
  return {
    logo_chemin: typeof ligne.logo_chemin === "string" && ligne.logo_chemin ? ligne.logo_chemin : null,
    logo_largeur: ligne.logo_largeur == null ? null : Number(ligne.logo_largeur),
    logo_hauteur: ligne.logo_hauteur == null ? null : Number(ligne.logo_hauteur),
    logo_maj: typeof ligne.logo_maj === "string" ? ligne.logo_maj : null,
    couleur_accent: typeof ligne.couleur_accent === "string" ? couleurOu(ligne.couleur_accent, "") || null : null,
    intro_devis: texte(ligne.intro_devis),
    conclusion_devis: texte(ligne.conclusion_devis),
    intro_facture: texte(ligne.intro_facture),
    conclusion_facture: texte(ligne.conclusion_facture),
    escompte_taux: Number(ligne.escompte_taux ?? 0) || 0,
    escompte_jours: Number(ligne.escompte_jours ?? 0) || 0,
    mode_reglement: (MODES_REGLEMENT as readonly string[]).includes(mode) ? (mode as ModeReglement) : "",
  };
}

/** Version du logo pour l'adresse (cache navigateur invalidé à chaque remplacement). */
export function versionLogo(logoMaj: string | null): string {
  if (!logoMaj) return "0";
  const t = Date.parse(logoMaj);
  return Number.isFinite(t) ? String(Math.floor(t / 1000)) : "0";
}
