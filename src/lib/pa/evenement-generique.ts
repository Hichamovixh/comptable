/**
 * Format d'événement webhook « générique » (JSON) : celui du simulateur, et le format par défaut du
 * client HTTP tant que partenaire.ts n'a pas été aligné sur la documentation du partenaire retenu.
 * Module pur.
 *
 *   { "id": "evt_…", "type": "statut", "identifiant": "…", "statut": "approuvee" | 205,
 *     "le": "2026-12-15T10:00:00Z", "message": "…" }
 *   { "id": "evt_…", "type": "statut_ereporting", "identifiant": "…", "statut": "acceptee" | "rejetee" | "deposee",
 *     "le": "…", "message": "…" }
 *   { "id": "evt_…", "type": "facture_recue", "identifiant": "…", "destinataire": "552032534",
 *     "fichier": { "base64": "…", "type": "application/pdf", "nom": "facture.pdf" } }   (fichier facultatif)
 */
import { ErreurPA, estStatutEReporting, estStatutPA, statutDepuisCode, type EvenementWebhook, type FichierRecu, type StatutPA } from "./types";

export const TAILLE_MAX_FICHIER_RECU = 10 * 1024 * 1024;

function chaine(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "";
}

/** Statut normé depuis un libellé (« approuvee ») ou un code du cycle de vie (205 / « 205 »). */
export function statutNormalise(v: unknown): StatutPA | null {
  if (estStatutPA(v)) return v;
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d{3}$/.test(v.trim()) ? Number(v) : NaN;
  return Number.isFinite(n) ? statutDepuisCode(n) : null;
}

export function dateIso(v: unknown, defaut: Date): string {
  const t = chaine(v, 40);
  const d = t ? new Date(t) : defaut;
  return Number.isNaN(d.getTime()) ? defaut.toISOString() : d.toISOString();
}

export function fichierDepuisBase64(v: unknown): FichierRecu | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const b64 = typeof o.base64 === "string" ? o.base64 : "";
  if (!b64) return null;
  if (b64.length > Math.ceil((TAILLE_MAX_FICHIER_RECU * 4) / 3) + 4) throw new ErreurPA("Fichier reçu trop volumineux", "validation", true);
  if (!/^[A-Za-z0-9+/=\r\n]+$/.test(b64)) throw new ErreurPA("Fichier reçu mal encodé", "validation", true);
  const contenu = Buffer.from(b64, "base64");
  const type = chaine(o.type, 60).toLowerCase();
  const estPdf = type === "application/pdf" || contenu.subarray(0, 5).toString("latin1") === "%PDF-";
  return {
    contenu,
    type: estPdf ? "application/pdf" : "application/xml",
    nom: chaine(o.nom, 120) || (estPdf ? "facture.pdf" : "facture.xml"),
  };
}

export function interpreterEvenementGenerique(corps: string, maintenant = new Date()): EvenementWebhook {
  let o: Record<string, unknown>;
  try {
    const v: unknown = JSON.parse(corps);
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("objet attendu");
    o = v as Record<string, unknown>;
  } catch {
    throw new ErreurPA("Événement illisible (JSON attendu)", "validation", true);
  }
  const id = chaine(o.id, 200);
  if (!/^[\w.:-]{1,200}$/.test(id)) throw new ErreurPA("Événement sans identifiant", "validation", true);
  const identifiant = chaine(o.identifiant, 200);
  if (o.type === "statut") {
    const statut = statutNormalise(o.statut);
    if (!identifiant || !statut) throw new ErreurPA("Événement de statut incomplet", "validation", true);
    const message = chaine(o.message, 500);
    return { type: "statut", id, identifiant, statut, le: dateIso(o.le, maintenant), ...(message ? { message } : {}) };
  }
  if (o.type === "statut_ereporting") {
    const statut = o.statut;
    if (!identifiant || !estStatutEReporting(statut)) throw new ErreurPA("Événement d'e-reporting incomplet", "validation", true);
    const message = chaine(o.message, 500);
    return { type: "statut_ereporting", id, identifiant, statut, le: dateIso(o.le, maintenant), ...(message ? { message } : {}) };
  }
  if (o.type === "facture_recue") {
    const destinataire = chaine(o.destinataire, 100);
    if (!identifiant || !destinataire) throw new ErreurPA("Événement de facture reçue incomplet", "validation", true);
    return { type: "facture_recue", id, identifiant, destinataire, fichier: fichierDepuisBase64(o.fichier) };
  }
  return { type: "ignore", id, raison: `Type d'événement non suivi : ${chaine(o.type, 60) || "absent"}` };
}
