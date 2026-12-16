/**
 * Extraction du XML CII embarqué dans un PDF Factur-X (pièce jointe « factur-x.xml », ou
 * « zugferd-invoice.xml » / « xrechnung.xml » des variantes allemandes). Module pur.
 *
 * Lecture volontairement simple et bornée, sans bibliothèque PDF :
 * 1. le flux référencé par la spécification de fichier (/EF /F n 0 R) portant le nom attendu ;
 * 2. à défaut (objets compressés dans un /ObjStm, nom codé autrement), tout flux /EmbeddedFile ;
 * 3. en dernier recours, tout flux dont le contenu est un CrossIndustryInvoice.
 * Les flux compressés (/FlateDecode) sont décompressés par zlib, avec une taille de sortie bornée.
 */
import { constants, inflateSync } from "node:zlib";
import { ErreurLectureCII, TAILLE_MAX_XML } from "./lecture-cii";

export const TAILLE_MAX_PDF = 10 * 1024 * 1024;
const FLUX_MAX = 5000;
const NOMS_XML = ["factur-x.xml", "zugferd-invoice.xml", "xrechnung.xml"];
const RACINE_CII = /<([A-Za-z_][\w.-]*:)?CrossIndustryInvoice[\s>/]/;

type Flux = { numero: number | null; dict: string; debut: number; fin: number };

function longueurObjet(s: string, numero: number): number | null {
  const m = new RegExp(`(?:^|[^0-9])${numero}\\s+0\\s+obj\\s*(\\d+)\\s*endobj`).exec(s);
  return m ? Number(m[1]) : null;
}

/** Liste les flux (stream … endstream) du fichier avec leur dictionnaire. */
function listerFlux(s: string): Flux[] {
  const flux: Flux[] = [];
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) && flux.length < FLUX_MAX) {
    // « endstream » contient aussi « stream » : on l'ignore
    if (m.index >= 3 && s.slice(m.index - 3, m.index) === "end") continue;
    const debut = m.index + m[0].length;
    const avant = s.lastIndexOf("obj", m.index);
    if (avant < 0) continue;
    const dict = s.slice(avant + 3, m.index);
    if (dict.length > 20_000) continue;
    const entete = s.slice(Math.max(0, avant - 30), avant);
    const num = /(\d+)\s+\d+\s+$/.exec(entete);
    let fin = -1;
    const lg = /\/Length\s+(\d+)(\s+\d+\s+R)?/.exec(dict);
    if (lg) {
      const n = lg[2] ? longueurObjet(s, Number(lg[1])) : Number(lg[1]);
      if (n !== null && debut + n <= s.length && /^\s*endstream/.test(s.slice(debut + n, debut + n + 30))) fin = debut + n;
    }
    if (fin < 0) {
      const e = s.indexOf("endstream", debut);
      if (e < 0) break;
      fin = e;
      // Fin de ligne avant « endstream » : ne fait pas partie des données
      if (s[fin - 1] === "\n") fin--;
      if (s[fin - 1] === "\r") fin--;
    }
    flux.push({ numero: num ? Number(num[1]) : null, dict, debut, fin });
    re.lastIndex = Math.max(re.lastIndex, fin);
  }
  return flux;
}

function decoder(pdf: Buffer, f: Flux): Buffer | null {
  const brut = pdf.subarray(f.debut, f.fin);
  const filtre = /\/Filter\s*(\[[^\]]*\]|\/\w+)/.exec(f.dict)?.[1] ?? "";
  const filtres = filtre.match(/\/\w+/g) ?? [];
  if (filtres.length === 0) return brut.length <= TAILLE_MAX_XML ? Buffer.from(brut) : null;
  if (filtres.length !== 1 || filtres[0] !== "/FlateDecode") return null;
  try {
    // Z_SYNC_FLUSH : tolère un flux dont la fin est tronquée ; sortie bornée (bombe de décompression)
    return inflateSync(brut, { maxOutputLength: TAILLE_MAX_XML, finishFlush: constants.Z_SYNC_FLUSH });
  } catch {
    return null;
  }
}

function texteXml(contenu: Buffer): string {
  const t = contenu.toString("utf8");
  return t.charCodeAt(0) === 0xfeff ? t.slice(1) : t;
}

/** Numéros des flux désignés par une spécification de fichier portant un nom Factur-X. */
function fluxNommes(s: string): Set<number> {
  const numeros = new Set<number>();
  for (const nom of NOMS_XML) {
    let i = s.indexOf(nom);
    let garde = 0;
    while (i >= 0 && garde++ < 50) {
      const debutObj = s.lastIndexOf(" obj", i);
      const finObj = s.indexOf("endobj", i);
      if (debutObj >= 0 && finObj > i) {
        const ef = /\/EF\s*<<[^>]*?\/(?:UF|F)\s+(\d+)\s+\d+\s+R/.exec(s.slice(debutObj, finObj));
        if (ef) numeros.add(Number(ef[1]));
      }
      i = s.indexOf(nom, i + nom.length);
    }
  }
  return numeros;
}

/** XML CII embarqué dans un PDF Factur-X ; lève ErreurLectureCII s'il est introuvable. */
export function extraireXmlFacturX(pdf: Buffer): string {
  if (pdf.length > TAILLE_MAX_PDF) throw new ErreurLectureCII("PDF trop volumineux (10 Mo maximum)");
  if (!pdf.subarray(0, 1024).toString("latin1").includes("%PDF-")) throw new ErreurLectureCII("Ce fichier n'est pas un PDF");
  const s = pdf.toString("latin1");
  if (/\/Encrypt\s/.test(s)) throw new ErreurLectureCII("PDF chiffré : XML Factur-X illisible");
  const flux = listerFlux(s);
  const nommes = fluxNommes(s);

  const ordre = [
    ...flux.filter((f) => f.numero !== null && nommes.has(f.numero)),
    ...flux.filter((f) => /\/EmbeddedFile\b/.test(f.dict) && !(f.numero !== null && nommes.has(f.numero))),
    ...flux.filter((f) => !/\/EmbeddedFile\b/.test(f.dict) && !(f.numero !== null && nommes.has(f.numero))),
  ];
  for (const f of ordre) {
    const contenu = decoder(pdf, f);
    if (!contenu) continue;
    const xml = texteXml(contenu);
    if (RACINE_CII.test(xml.slice(0, 4000))) return xml;
  }
  throw new ErreurLectureCII("Aucun XML Factur-X (CII) trouvé dans le PDF");
}
