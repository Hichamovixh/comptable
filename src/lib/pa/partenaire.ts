/**
 * ============================================================================================
 *  MAPPING DU PARTENAIRE PLATEFORME AGRÉÉE — À ALIGNER SUR LA DOCUMENTATION API DU PARTENAIRE RETENU
 * ============================================================================================
 *
 * Ce fichier est le SEUL endroit du code qui dépend de l'API propriétaire de la plateforme agréée
 * (chemins, authentification, formats de requête et de réponse, codes de statut, webhooks).
 * Le transport (délais, nouvelles tentatives, traduction des erreurs HTTP, journalisation sans
 * secret) est dans http.ts et ne doit pas avoir à changer.
 *
 * ÉTAT ACTUEL : aucun partenaire n'est encore choisi. Les chemins et formats ci-dessous sont une
 * HYPOTHÈSE GÉNÉRIQUE de type REST/JSON, cohérente avec ce que proposent habituellement les
 * plateformes orientées éditeurs (dépôt du Factur-X en multipart, identifiant renvoyé, statuts du
 * cycle de vie consultables et poussés par webhook, annuaire interrogeable par SIREN). Ils ne
 * décrivent l'API d'AUCUNE plateforme réelle. Avant la mise en production :
 *   1. remplacer chaque chemin, champ et en-tête par ceux de la documentation du partenaire ;
 *   2. compléter correspondanceStatuts() avec ses codes ;
 *   3. aligner la vérification de signature des webhooks (en-têtes, message signé, algorithme) ;
 *   4. rejouer les tests (npm test) et la recette décrite dans docs/PLATEFORME-AGREE.md.
 * Module pur (aucune variable d'environnement lue ici : la configuration est passée par index.ts).
 */
import { dateIso, fichierDepuisBase64, statutNormalise } from "./evenement-generique";
import {
  ErreurPA,
  estStatutEReporting,
  type DepotEReporting,
  type DepotFacture,
  type Destinataire,
  type EtatEReporting,
  type EtatTransmission,
  type EvenementStatut,
  type EvenementWebhook,
  type FichierRecu,
  type ReponseFactureRecue,
  type ResultatDepot,
  type ResultatDepotEReporting,
  type StatutEReporting,
  type StatutPA,
} from "./types";

export type RequetePA = {
  methode: "GET" | "POST" | "PUT" | "PATCH";
  /** Chemin relatif à PA_API_URL (commence par « / »). */
  chemin: string;
  json?: unknown;
  formulaire?: FormData;
  entetes?: Record<string, string>;
  /** Vrai si la requête peut être rejouée sans effet de bord (GET, ou POST avec clé d'idempotence). */
  rejouable: boolean;
  /** Une réponse 404 signifie « absent » (annuaire) plutôt qu'une erreur. */
  absentSi404?: boolean;
};

/** À ALIGNER : schéma d'authentification (Bearer, en-tête X-API-Key, OAuth2 client credentials…). */
export function entetesAuthentification(cleApi: string): Record<string, string> {
  return { Authorization: `Bearer ${cleApi}` };
}

/** À ALIGNER : en-têtes du webhook (horodatage et signature HMAC-SHA256 de « horodatage.corps »). */
export const ENTETES_WEBHOOK = { horodatage: "x-pa-horodatage", signature: "x-pa-signature" } as const;

/**
 * À ALIGNER : codes ou libellés de statut du partenaire → statuts normés de l'application.
 * Les codes numériques du cycle de vie (200 à 213) et nos propres libellés sont reconnus d'office.
 */
const CORRESPONDANCE_STATUTS: Record<string, StatutPA> = {
  DEPOSITED: "deposee",
  SUBMITTED: "deposee",
  ISSUED: "emise",
  RECEIVED: "recue",
  MADE_AVAILABLE: "mise_a_disposition",
  AVAILABLE: "mise_a_disposition",
  IN_HAND: "prise_en_charge",
  APPROVED: "approuvee",
  PARTIALLY_APPROVED: "approuvee_partiellement",
  DISPUTED: "en_litige",
  SUSPENDED: "suspendue",
  COMPLETED: "completee",
  REFUSED: "refusee",
  PAYMENT_SENT: "paiement_transmis",
  PAID: "encaissee",
  COLLECTED: "encaissee",
  REJECTED: "rejetee",
};

export function correspondanceStatuts(v: unknown): StatutPA | null {
  const normalise = statutNormalise(typeof v === "string" ? v.trim().toLowerCase() : v);
  if (normalise) return normalise;
  return typeof v === "string" ? CORRESPONDANCE_STATUTS[v.trim().toUpperCase()] ?? null : null;
}

function objet(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function chaine(v: unknown, max = 200): string {
  return typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "";
}

function segment(identifiant: string): string {
  if (!/^[\w.:-]{1,200}$/.test(identifiant)) throw new ErreurPA("Identifiant de plateforme invalide", "validation", true);
  return encodeURIComponent(identifiant);
}

/** À ALIGNER : message d'erreur renvoyé par le partenaire (corps JSON d'une réponse 4xx). */
export function messageErreurPartenaire(corps: unknown): string | null {
  const o = objet(corps);
  const m = chaine(o.message, 300) || chaine(objet(o.error).message, 300) || chaine(o.detail, 300) || chaine(o.error, 300);
  return m || null;
}

// ---------------------------------------------------------------------
// Dépôt d'une facture émise
// ---------------------------------------------------------------------
/** À ALIGNER : POST /invoices (multipart : fichier Factur-X + métadonnées de routage). */
export function requeteDepot(d: DepotFacture): RequetePA {
  const formulaire = new FormData();
  formulaire.append("file", new Blob([new Uint8Array(d.fichier.contenu)], { type: d.fichier.type }), d.fichier.nom);
  formulaire.append(
    "metadata",
    JSON.stringify({
      invoiceNumber: d.numero,
      documentType: d.typeDocument,
      issueDate: d.dateEmission,
      totalAmount: d.montantTtc,
      sender: { siren: d.emetteur.siren, name: d.emetteur.nom },
      recipient: { siren: d.destinataire.siren, electronicAddress: d.destinataire.adresse, name: d.destinataire.nom },
    }),
  );
  return { methode: "POST", chemin: "/invoices", formulaire, entetes: { "Idempotency-Key": d.idempotence }, rejouable: true };
}

/** À ALIGNER : réponse du dépôt → identifiant attribué et premier statut. */
export function lireReponseDepot(corps: unknown, maintenant: Date): ResultatDepot {
  const o = objet(corps);
  const identifiant = chaine(o.id) || chaine(o.invoiceId);
  if (!identifiant) throw new ErreurPA("Réponse de dépôt sans identifiant", "reponse", false);
  return { identifiant, statut: correspondanceStatuts(o.status) ?? "deposee", le: dateIso(o.createdAt ?? o.date, maintenant) };
}

// ---------------------------------------------------------------------
// Statut et historique
// ---------------------------------------------------------------------
/** À ALIGNER : GET /invoices/{id}/status. */
export function requeteStatut(identifiant: string): RequetePA {
  return { methode: "GET", chemin: `/invoices/${segment(identifiant)}/status`, rejouable: true };
}

/** À ALIGNER : { status, date, message, history: [{ status, date, message }] }. */
export function lireReponseStatut(corps: unknown, maintenant: Date): EtatTransmission {
  const o = objet(corps);
  const historique: EvenementStatut[] = (Array.isArray(o.history) ? o.history : [])
    .slice(0, 100)
    .map((h): EvenementStatut | null => {
      const e = objet(h);
      const statut = correspondanceStatuts(e.status);
      if (!statut) return null;
      const message = chaine(e.message, 500);
      return { statut, le: dateIso(e.date, maintenant), ...(message ? { message } : {}) };
    })
    .filter((e): e is EvenementStatut => e !== null);
  const statut = correspondanceStatuts(o.status) ?? historique[historique.length - 1]?.statut;
  if (!statut) throw new ErreurPA("Statut inconnu renvoyé par la plateforme", "reponse", false);
  const message = chaine(o.message, 500);
  return { statut, le: dateIso(o.date, maintenant), ...(message ? { message } : {}), historique };
}

// ---------------------------------------------------------------------
// Annuaire
// ---------------------------------------------------------------------
/** À ALIGNER : GET /directory/{siren} (404 : absent de l'annuaire). */
export function requeteAnnuaire(siren: string): RequetePA {
  if (!/^\d{9}$/.test(siren)) throw new ErreurPA("SIREN invalide (9 chiffres)", "validation", true);
  return { methode: "GET", chemin: `/directory/${siren}`, rejouable: true, absentSi404: true };
}

/** À ALIGNER : { siren, name, electronicAddress, platform }. */
export function lireReponseAnnuaire(corps: unknown, siren: string): Destinataire | null {
  const o = objet(corps);
  const adresse = chaine(o.electronicAddress, 100) || chaine(o.address, 100);
  if (!adresse) return null;
  const plateforme = chaine(o.platform, 100);
  return { siren: chaine(o.siren, 9) || siren, nom: chaine(o.name, 200), adresse, ...(plateforme ? { plateforme } : {}) };
}

// ---------------------------------------------------------------------
// Factures reçues
// ---------------------------------------------------------------------
/** À ALIGNER : GET /received-invoices/{id}/file (Factur-X de préférence, sinon XML CII). */
export function requeteTelechargement(identifiant: string): RequetePA {
  return { methode: "GET", chemin: `/received-invoices/${segment(identifiant)}/file`, entetes: { Accept: "application/pdf, application/xml" }, rejouable: true };
}

export function lireTelechargement(contenu: Buffer, typeContenu: string, identifiant: string): FichierRecu {
  const estPdf = /pdf/i.test(typeContenu) || contenu.subarray(0, 5).toString("latin1") === "%PDF-";
  return { contenu, type: estPdf ? "application/pdf" : "application/xml", nom: `${identifiant.replace(/[^\w.-]/g, "_")}.${estPdf ? "pdf" : "xml"}` };
}

/** À ALIGNER : POST /received-invoices/{id}/status ({ status: APPROVED | REFUSED, reason }). */
export function requeteReponseRecue(identifiant: string, reponse: ReponseFactureRecue, motif?: string): RequetePA {
  return {
    methode: "POST",
    chemin: `/received-invoices/${segment(identifiant)}/status`,
    json: { status: reponse === "approuvee" ? "APPROVED" : "REFUSED", ...(motif ? { reason: motif.slice(0, 500) } : {}) },
    entetes: { "Idempotency-Key": `reponse-${identifiant}-${reponse}` },
    rejouable: true,
  };
}

// ---------------------------------------------------------------------
// Encaissement (statut « encaissée » émis par le vendeur)
// ---------------------------------------------------------------------
/** À ALIGNER : POST /invoices/{id}/payments ({ date, amount }). */
export function requeteEncaissement(identifiant: string, e: { date: string; montant: number }): RequetePA {
  return {
    methode: "POST",
    chemin: `/invoices/${segment(identifiant)}/payments`,
    json: { date: e.date, amount: Math.round(e.montant * 100) / 100 },
    entetes: { "Idempotency-Key": `encaissement-${identifiant}-${e.date}` },
    rejouable: true,
  };
}

export function lireReponseEncaissement(corps: unknown, maintenant: Date): EvenementStatut {
  const o = objet(corps);
  return { statut: correspondanceStatuts(o.status) ?? "encaissee", le: dateIso(o.date, maintenant) };
}

// ---------------------------------------------------------------------
// E-reporting (transactions et paiements transmis à l'administration)
// ---------------------------------------------------------------------
/**
 * À ALIGNER : codes de statut d'une déclaration d'e-reporting chez le partenaire → statuts de
 * l'application (déposée, acceptée, rejetée). Nos propres libellés sont reconnus d'office.
 */
const CORRESPONDANCE_STATUTS_EREPORTING: Record<string, StatutEReporting> = {
  RECEIVED: "deposee",
  DEPOSITED: "deposee",
  SUBMITTED: "deposee",
  PENDING: "deposee",
  PROCESSING: "deposee",
  TRANSMITTED: "deposee",
  ACCEPTED: "acceptee",
  VALIDATED: "acceptee",
  REJECTED: "rejetee",
  REFUSED: "rejetee",
  ERROR: "rejetee",
};

export function correspondanceStatutsEReporting(v: unknown): StatutEReporting | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  if (estStatutEReporting(t.toLowerCase())) return t.toLowerCase() as StatutEReporting;
  return CORRESPONDANCE_STATUTS_EREPORTING[t.toUpperCase()] ?? null;
}

/**
 * À ALIGNER : POST /e-reporting (JSON). Hypothèse : le partenaire accepte une déclaration par flux
 * et par période, rattachée au SIREN du déclarant, avec les données au format de l'application ;
 * il les convertit au format de l'administration. Si le partenaire impose son propre format
 * (champ par champ), la conversion depuis « compta-ereporting/1 » se fait ICI et seulement ici.
 */
export function requeteDepotEReporting(d: DepotEReporting): RequetePA {
  return {
    methode: "POST",
    chemin: "/e-reporting",
    json: {
      type: d.flux === "transactions" ? "TRANSACTIONS" : "PAYMENTS",
      period: { start: d.periode.debut, end: d.periode.fin },
      version: d.version,
      ...(d.remplace ? { replaces: d.remplace } : {}),
      declarant: { siren: d.declarant.siren, name: d.declarant.nom },
      data: d.donnees,
    },
    entetes: { "Idempotency-Key": `ereporting-${d.idempotence}` },
    rejouable: true,
  };
}

/** À ALIGNER : réponse du dépôt { id, status, createdAt }. */
export function lireReponseDepotEReporting(corps: unknown, maintenant: Date): ResultatDepotEReporting {
  const o = objet(corps);
  const identifiant = chaine(o.id) || chaine(o.reportId);
  if (!identifiant) throw new ErreurPA("Réponse de dépôt d'e-reporting sans identifiant", "reponse", false);
  return { identifiant, statut: correspondanceStatutsEReporting(o.status) ?? "deposee", le: dateIso(o.createdAt ?? o.date, maintenant) };
}

/** À ALIGNER : GET /e-reporting/{id}. */
export function requeteStatutEReporting(identifiant: string): RequetePA {
  return { methode: "GET", chemin: `/e-reporting/${segment(identifiant)}`, rejouable: true };
}

/** À ALIGNER : { status, date, message, history: [{ status, date, message }] }. */
export function lireReponseStatutEReporting(corps: unknown, maintenant: Date): EtatEReporting {
  const o = objet(corps);
  const historique = (Array.isArray(o.history) ? o.history : [])
    .slice(0, 100)
    .map((h) => {
      const e = objet(h);
      const statut = correspondanceStatutsEReporting(e.status);
      if (!statut) return null;
      const message = chaine(e.message, 500);
      return { statut, le: dateIso(e.date, maintenant), ...(message ? { message } : {}) };
    })
    .filter((e): e is EtatEReporting["historique"][number] => e !== null);
  const statut = correspondanceStatutsEReporting(o.status) ?? historique[historique.length - 1]?.statut;
  if (!statut) throw new ErreurPA("Statut d'e-reporting inconnu renvoyé par la plateforme", "reponse", false);
  const message = chaine(o.message, 500);
  return { statut, le: dateIso(o.date, maintenant), ...(message ? { message } : {}), historique };
}

// ---------------------------------------------------------------------
// Webhooks
// ---------------------------------------------------------------------
/**
 * À ALIGNER : corps des webhooks du partenaire. Hypothèse : { id, type: "invoice.status" |
 * "invoice.received" | "ereporting.status", data: { invoiceId | reportId, status, date, message, recipient,
 * file: { base64, type, name } } }.
 * Le format générique du simulateur ({ id, type: "statut" | "facture_recue", … }) est aussi accepté.
 */
export function interpreterWebhookPartenaire(corps: string, maintenant: Date): EvenementWebhook {
  let o: Record<string, unknown>;
  try {
    o = objet(JSON.parse(corps));
  } catch {
    throw new ErreurPA("Événement illisible (JSON attendu)", "validation", true);
  }
  const id = chaine(o.id);
  if (!/^[\w.:-]{1,200}$/.test(id)) throw new ErreurPA("Événement sans identifiant", "validation", true);
  const data = objet(o.data);
  const type = chaine(o.type, 60);
  if (type === "invoice.status" || type === "statut") {
    const identifiant = chaine(data.invoiceId) || chaine(o.identifiant);
    const statut = correspondanceStatuts(data.status ?? o.statut);
    if (!identifiant || !statut) throw new ErreurPA("Événement de statut incomplet", "validation", true);
    const message = chaine(data.message ?? o.message, 500);
    return { type: "statut", id, identifiant, statut, le: dateIso(data.date ?? o.le, maintenant), ...(message ? { message } : {}) };
  }
  if (type === "ereporting.status" || type === "statut_ereporting") {
    const identifiant = chaine(data.reportId) || chaine(o.identifiant);
    const statut = correspondanceStatutsEReporting(data.status ?? o.statut);
    if (!identifiant || !statut) throw new ErreurPA("Événement d'e-reporting incomplet", "validation", true);
    const message = chaine(data.message ?? o.message, 500);
    return { type: "statut_ereporting", id, identifiant, statut, le: dateIso(data.date ?? o.le, maintenant), ...(message ? { message } : {}) };
  }
  if (type === "invoice.received" || type === "facture_recue") {
    const identifiant = chaine(data.invoiceId) || chaine(o.identifiant);
    const destinataire = chaine(data.recipient, 100) || chaine(o.destinataire, 100);
    if (!identifiant || !destinataire) throw new ErreurPA("Événement de facture reçue incomplet", "validation", true);
    const brut = objet(data.file ?? o.fichier);
    const fichier = fichierDepuisBase64({ base64: brut.base64, type: brut.type, nom: brut.name ?? brut.nom });
    return { type: "facture_recue", id, identifiant, destinataire, fichier };
  }
  return { type: "ignore", id, raison: `Type d'événement non suivi : ${type || "absent"}` };
}
