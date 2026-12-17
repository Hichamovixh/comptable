/**
 * Préparation d'un logo envoyé (module Node, sans dépendance Next.js) :
 * type réel contrôlé par signature d'octets, taille et dimensions plafonnées, puis ré-encodage par sharp
 * (fourni avec Next.js) en PNG 8 bits sRGB, aplati sur fond blanc (pas de transparence : compatible PDF/A-3b)
 * et sans aucune métadonnée (EXIF, GPS, profils, commentaires).
 */
import {
  DIMENSION_MAX_ENTREE_LOGO,
  HAUTEUR_MAX_LOGO,
  LARGEUR_MAX_LOGO,
  TAILLE_MAX_LOGO,
  detecterTypeImage,
  logoCompatiblePdfA,
} from "./identite";

export type LogoPrepare = { png: Buffer; largeur: number; hauteur: number };

type Sharp = typeof import("sharp").default;

async function chargerSharp(): Promise<Sharp> {
  try {
    return (await import("sharp")).default;
  } catch {
    throw new Error("Traitement des images indisponible sur ce serveur (module sharp absent) : logo non enregistré");
  }
}

export async function preparerLogo(octets: Buffer): Promise<LogoPrepare> {
  if (octets.length === 0) throw new Error("Logo : fichier vide");
  if (octets.length > TAILLE_MAX_LOGO) throw new Error("Logo : 2 Mo maximum");
  const type = detecterTypeImage(octets);
  if (!type) throw new Error("Logo : seuls les fichiers PNG et JPEG sont acceptés (contenu du fichier vérifié)");

  const sharp = await chargerSharp();
  let meta: { width?: number; height?: number; format?: string };
  try {
    meta = await sharp(octets, { limitInputPixels: DIMENSION_MAX_ENTREE_LOGO * DIMENSION_MAX_ENTREE_LOGO, failOn: "error" }).metadata();
  } catch {
    throw new Error("Logo : image illisible ou endommagée");
  }
  if (meta.format !== type) throw new Error("Logo : contenu du fichier incohérent");
  const l = meta.width ?? 0;
  const h = meta.height ?? 0;
  if (l < 16 || h < 16) throw new Error("Logo : image trop petite (16 × 16 pixels minimum)");
  if (l > DIMENSION_MAX_ENTREE_LOGO || h > DIMENSION_MAX_ENTREE_LOGO) {
    throw new Error(`Logo : ${DIMENSION_MAX_ENTREE_LOGO} × ${DIMENSION_MAX_ENTREE_LOGO} pixels maximum`);
  }

  try {
    const { data, info } = await sharp(octets, { limitInputPixels: DIMENSION_MAX_ENTREE_LOGO * DIMENSION_MAX_ENTREE_LOGO, failOn: "error" })
      .autoOrient()
      .resize({ width: LARGEUR_MAX_LOGO, height: HAUTEUR_MAX_LOGO, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .toColourspace("srgb")
      .removeAlpha()
      .png({ compressionLevel: 9, palette: false, progressive: false })
      .toBuffer({ resolveWithObject: true });
    if (!logoCompatiblePdfA(data)) throw new Error("transparence résiduelle");
    return { png: data, largeur: info.width, hauteur: info.height };
  } catch {
    throw new Error("Logo : conversion impossible, essayez un autre fichier PNG ou JPEG");
  }
}

/** Chemin de stockage : dossier de l'entreprise (contrôlé par la RLS du bucket), nom généré par le serveur. */
export function cheminLogo(entrepriseId: string, id: string = crypto.randomUUID()): string {
  return `${entrepriseId}/logo-${id}.png`;
}
