/**
 * Lecture des relevés bancaires : CSV (formats des banques françaises) et OFX.
 * Module pur, sans dépendance serveur.
 */
import { createHash } from "node:crypto";

export type OperationLue = { date: string; libelle: string; montant: number; empreinte: string };
export type ResultatLecture = { format: "csv" | "ofx"; operations: OperationLue[]; ignorees: number; solde: number | null };

/** UTF-8 si valide, sinon Windows-1252 (exports CSV de la plupart des banques). */
export function decoder(octets: Uint8Array): string {
  let texte: string;
  try {
    texte = new TextDecoder("utf-8", { fatal: true }).decode(octets);
  } catch {
    texte = new TextDecoder("windows-1252").decode(octets);
  }
  return texte.replace(/^﻿/, "");
}

const normaliser = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** « 1 234,56 », « -1.234,56 », « 1234.56 », « 12,00 € » → nombre ; null si vide/illisible. */
export function lireMontant(brut: string): number | null {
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
  const virgule = s.lastIndexOf(",");
  const point = s.lastIndexOf(".");
  if (virgule >= 0 && point >= 0) {
    s = virgule > point ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (virgule >= 0) {
    s = s.replace(/,/g, (_, i: number) => (i === virgule ? "." : ""));
  } else if (point >= 0) {
    const points = (s.match(/\./g) ?? []).length;
    // « 1.234.567 » ou « 1.234 » (3 décimales) : séparateur de milliers ; sinon point décimal
    if (points > 1 || /^-?\d{1,3}\.\d{3}$/.test(s)) s = s.replace(/\./g, "");
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.round((negatif ? -n : n) * 100) / 100;
}

/** jj/mm/aaaa, jj/mm/aa, jj-mm-aaaa, jj.mm.aaaa, aaaa-mm-jj, aaaammjj → ISO. */
export function lireDate(brut: string): string | null {
  const s = brut.trim().slice(0, 19);
  let a: number, m: number, j: number;
  let r = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (r) [a, m, j] = [Number(r[1]), Number(r[2]), Number(r[3])];
  else if ((r = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/))) {
    [j, m, a] = [Number(r[1]), Number(r[2]), Number(r[3])];
    if (a < 100) a += 2000;
  } else if ((r = s.match(/^(\d{4})(\d{2})(\d{2})/))) [a, m, j] = [Number(r[1]), Number(r[2]), Number(r[3])];
  else return null;
  const d = new Date(Date.UTC(a, m - 1, j));
  if (d.getUTCFullYear() !== a || d.getUTCMonth() !== m - 1 || d.getUTCDate() !== j) return null;
  return d.toISOString().slice(0, 10);
}

/** Découpe CSV avec guillemets (RFC 4180) et séparateur détecté. */
export function decouperCsv(texte: string): string[][] {
  const premieres = texte.split(/\r?\n/).slice(0, 15).join("\n");
  const compte = (c: string) => (premieres.match(new RegExp(c === "|" ? "\\|" : c, "g")) ?? []).length;
  const sep = [";", "\t", ",", "|"].sort((x, y) => compte(y) - compte(x))[0];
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

type Colonnes = { date: number; libelle: number[]; montant: number; debit: number; credit: number };

function reperer(entete: string[]): Colonnes | null {
  const h = entete.map(normaliser);
  const trouver = (re: RegExp, sauf?: RegExp) => h.findIndex((x) => re.test(x) && !(sauf && sauf.test(x)));
  let date = trouver(/date.*(operation|op\.|comptab)|^date$|date op/);
  if (date < 0) date = trouver(/date|booking|transaction date/, /valeur|value/);
  const libelle = h
    .map((x, i) => (/libel|descript|intitul|detail|label|motif|nature|information|beneficiaire|tiers|reference/.test(x) ? i : -1))
    .filter((i) => i >= 0 && i !== date);
  const debit = trouver(/debit/);
  const credit = trouver(/credit/);
  const montant = trouver(/montant|amount|somme|valeur.*eur|^eur$/, /debit|credit|solde/);
  if (date < 0 || (montant < 0 && debit < 0 && credit < 0)) return null;
  return { date, libelle, montant, debit, credit };
}

export function empreinte(date: string, montant: number, libelle: string, rang: number, fitid = ""): string {
  const base = fitid ? `ofx|${fitid}` : `${date}|${montant.toFixed(2)}|${normaliser(libelle)}|${rang}`;
  return createHash("sha256").update(base).digest("hex").slice(0, 32);
}

function avecEmpreintes(ops: Omit<OperationLue, "empreinte">[], fitids?: string[]): OperationLue[] {
  const vus = new Map<string, number>();
  return ops.map((o, i) => {
    const cle = `${o.date}|${o.montant}|${normaliser(o.libelle)}`;
    const rang = (vus.get(cle) ?? 0) + 1;
    vus.set(cle, rang);
    return { ...o, empreinte: empreinte(o.date, o.montant, o.libelle, rang, fitids?.[i] ?? "") };
  });
}

export function lireCsv(texte: string): ResultatLecture {
  const lignes = decouperCsv(texte);
  const iEntete = lignes.findIndex((l) => reperer(l) !== null);
  if (iEntete < 0) throw new Error("En-têtes introuvables : il faut au moins une colonne Date et une colonne Montant (ou Débit/Crédit)");
  const col = reperer(lignes[iEntete])!;
  const ops: Omit<OperationLue, "empreinte">[] = [];
  let ignorees = 0;
  for (const l of lignes.slice(iEntete + 1)) {
    const date = lireDate(l[col.date] ?? "");
    let montant: number | null = null;
    if (col.debit >= 0 || col.credit >= 0) {
      const d = col.debit >= 0 ? lireMontant(l[col.debit] ?? "") : null;
      const c = col.credit >= 0 ? lireMontant(l[col.credit] ?? "") : null;
      if (d) montant = -Math.abs(d);
      else if (c) montant = Math.abs(c);
    }
    if (montant === null && col.montant >= 0) montant = lireMontant(l[col.montant] ?? "");
    const libelle = col.libelle.map((i) => l[i] ?? "").filter(Boolean).join(" - ").replace(/\s+/g, " ").slice(0, 300);
    if (!date || montant === null || montant === 0) {
      ignorees++;
      continue;
    }
    ops.push({ date, libelle, montant });
  }
  return { format: "csv", operations: avecEmpreintes(ops), ignorees, solde: null };
}

export function lireOfx(texte: string): ResultatLecture {
  const balise = (bloc: string, nom: string) => {
    const r = bloc.match(new RegExp(`<${nom}>([^<\\r\\n]*)`, "i"));
    return r ? r[1].trim() : "";
  };
  const blocs = texte.match(/<STMTTRN>[\s\S]*?(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>)/gi) ?? [];
  const ops: Omit<OperationLue, "empreinte">[] = [];
  const fitids: string[] = [];
  let ignorees = 0;
  for (const b of blocs) {
    const date = lireDate(balise(b, "DTPOSTED"));
    const montant = lireMontant(balise(b, "TRNAMT"));
    const libelle = [balise(b, "NAME"), balise(b, "MEMO")].filter(Boolean).join(" - ").slice(0, 300);
    if (!date || montant === null || montant === 0) {
      ignorees++;
      continue;
    }
    ops.push({ date, libelle, montant });
    fitids.push(balise(b, "FITID"));
  }
  const ledger = texte.match(/<LEDGERBAL>[\s\S]*?<BALAMT>([^<\r\n]+)/i);
  return { format: "ofx", operations: avecEmpreintes(ops, fitids), ignorees, solde: ledger ? lireMontant(ledger[1]) : null };
}

export function lireReleve(octets: Uint8Array): ResultatLecture {
  const texte = decoder(octets);
  if (/<OFX>|OFXHEADER/i.test(texte.slice(0, 2000))) return lireOfx(texte);
  return lireCsv(texte);
}
