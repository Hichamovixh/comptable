/** Rendu de QR codes sans image : SVG (pages) et matrice de modules (PDF vectoriel, compatible PDF/A). */
import QRCode from "qrcode";

export type MatriceQr = { taille: number; noir: (x: number, y: number) => boolean };

export function matriceQr(contenu: string): MatriceQr {
  const qr = QRCode.create(contenu, { errorCorrectionLevel: "M" });
  const { size, data } = qr.modules;
  return { taille: size, noir: (x, y) => Boolean(data[y * size + x]) };
}

/** SVG autonome (un seul chemin), marge de 2 modules. */
export function svgQr(contenu: string, pixels = 120): string {
  const m = matriceQr(contenu);
  const marge = 2;
  const cote = m.taille + 2 * marge;
  let d = "";
  for (let y = 0; y < m.taille; y++) {
    for (let x = 0; x < m.taille; x++) if (m.noir(x, y)) d += `M${x + marge} ${y + marge}h1v1h-1z`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${cote} ${cote}" width="${pixels}" height="${pixels}" shape-rendering="crispEdges" role="img" aria-label="QR code de virement"><rect width="${cote}" height="${cote}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
