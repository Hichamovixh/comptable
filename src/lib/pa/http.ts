/**
 * Client HTTP générique de la plateforme agréée : transport seulement (URL de base, authentification,
 * délai maximal, une nouvelle tentative pour les requêtes rejouables, traduction des erreurs HTTP,
 * journalisation sans secret). Tout ce qui dépend de l'API du partenaire est dans partenaire.ts.
 * Module pur : la configuration (variables serveur) est lue par index.ts et passée au constructeur.
 */
import * as P from "./partenaire";
import { verifierSignature } from "./signature";
import {
  ErreurPA,
  type DepotEReporting,
  type DepotFacture,
  type Destinataire,
  type EtatEReporting,
  type EtatTransmission,
  type EvenementStatut,
  type EvenementWebhook,
  type FichierRecu,
  type FournisseurPA,
  type ReponseFactureRecue,
  type ResultatDepot,
  type ResultatDepotEReporting,
} from "./types";

export const DELAI_PAR_DEFAUT_MS = 15_000;
const TAILLE_MAX_REPONSE = 15 * 1024 * 1024;

export type ConfigHttp = {
  nom: string;
  libelle: string;
  urlApi: string;
  cleApi: string;
  secretWebhook: string;
  delaiMs?: number;
  /** Injection pour les tests ; fetch global par défaut. */
  fetch?: typeof fetch;
  /** Journal des appels (méthode, chemin, statut, durée : jamais d'en-tête ni de corps). */
  journal?: (ligne: string) => void;
  attente?: (ms: number) => Promise<void>;
  horloge?: () => Date;
};

type Reponse = { statut: number; type: string; contenu: Buffer };

/** Message lisible pour un statut HTTP d'erreur ; `definitive` : inutile de réessayer à l'identique. */
export function traduireStatutHttp(statut: number, detail: string | null): ErreurPA {
  const precision = detail ? ` : ${detail}` : "";
  if (statut === 400 || statut === 422) return new ErreurPA(`Demande refusée par la plateforme${precision}`, "validation", true, statut);
  if (statut === 401 || statut === 403) return new ErreurPA("Accès refusé par la plateforme : clé API invalide ou droits insuffisants (PA_API_KEY)", "authentification", false, statut);
  if (statut === 404) return new ErreurPA(`Introuvable sur la plateforme${precision}`, "introuvable", true, statut);
  if (statut === 409) return new ErreurPA(`Conflit signalé par la plateforme${precision}`, "conflit", true, statut);
  if (statut === 413) return new ErreurPA("Fichier trop volumineux pour la plateforme", "validation", true, statut);
  if (statut === 429) return new ErreurPA("Trop de requêtes vers la plateforme : nouvel essai plus tard", "limite", false, statut);
  if (statut >= 500) return new ErreurPA("Plateforme agréée momentanément indisponible : nouvel essai plus tard", "indisponible", false, statut);
  return new ErreurPA(`Réponse inattendue de la plateforme (HTTP ${statut})`, "reponse", false, statut);
}

/** Détail d'erreur du partenaire, nettoyé (pas de retour à la ligne, longueur bornée). */
function detailErreur(r: Reponse): string | null {
  if (!/json/i.test(r.type)) return null;
  try {
    const m = P.messageErreurPartenaire(JSON.parse(r.contenu.toString("utf8")));
    return m ? m.replace(/[\r\n\t]+/g, " ").slice(0, 300) : null;
  } catch {
    return null;
  }
}

export class FournisseurHttp implements FournisseurPA {
  readonly nom: string;
  readonly libelle: string;
  readonly simulation = false;
  private readonly base: URL;
  private readonly cle: string;
  private readonly secret: string;
  private readonly delai: number;
  private readonly fetchFn: typeof fetch;
  private readonly journal: (ligne: string) => void;
  private readonly attente: (ms: number) => Promise<void>;
  private readonly horloge: () => Date;

  constructor(c: ConfigHttp) {
    if (!/^[a-z0-9_-]{2,40}$/.test(c.nom)) throw new ErreurPA("PA_FOURNISSEUR invalide (minuscules, chiffres, - ou _)", "configuration", true);
    let base: URL;
    try {
      base = new URL(c.urlApi);
    } catch {
      throw new ErreurPA("PA_API_URL invalide", "configuration", true);
    }
    const local = base.hostname === "localhost" || base.hostname === "127.0.0.1";
    if (base.protocol !== "https:" && !(local && base.protocol === "http:")) {
      throw new ErreurPA("PA_API_URL doit être en https://", "configuration", true);
    }
    if (!c.cleApi) throw new ErreurPA("PA_API_KEY manquante", "configuration", true);
    this.nom = c.nom;
    this.libelle = c.libelle;
    this.base = base;
    this.cle = c.cleApi;
    this.secret = c.secretWebhook;
    this.delai = c.delaiMs ?? DELAI_PAR_DEFAUT_MS;
    this.fetchFn = c.fetch ?? fetch;
    this.journal = c.journal ?? ((l) => console.info(l));
    this.attente = c.attente ?? ((ms) => new Promise((ok) => setTimeout(ok, ms)));
    this.horloge = c.horloge ?? (() => new Date());
  }

  private url(chemin: string): string {
    const prefixe = this.base.pathname.replace(/\/+$/, "");
    const u = new URL(this.base.toString());
    u.pathname = `${prefixe}${chemin}`;
    u.search = "";
    return u.toString();
  }

  private async unAppel(req: P.RequetePA): Promise<Reponse> {
    const entetes: Record<string, string> = { Accept: "application/json", ...req.entetes, ...P.entetesAuthentification(this.cle) };
    let corps: BodyInit | undefined;
    if (req.json !== undefined) {
      entetes["Content-Type"] = "application/json";
      corps = JSON.stringify(req.json);
    } else if (req.formulaire) {
      corps = req.formulaire;
    }
    const debut = Date.now();
    let res: Response;
    try {
      res = await this.fetchFn(this.url(req.chemin), {
        method: req.methode,
        headers: entetes,
        body: corps,
        signal: AbortSignal.timeout(this.delai),
        redirect: "error",
        cache: "no-store",
      });
    } catch (e) {
      const nom = e instanceof Error ? e.name : "";
      this.journal(`PA ${req.methode} ${req.chemin} : échec réseau (${nom || "inconnu"}) en ${Date.now() - debut} ms`);
      if (nom === "TimeoutError" || nom === "AbortError") {
        throw new ErreurPA(`Plateforme agréée : pas de réponse en ${Math.round(this.delai / 1000)} s`, "delai", false);
      }
      throw new ErreurPA("Plateforme agréée injoignable : vérifiez PA_API_URL ou réessayez plus tard", "reseau", false);
    }
    const annonce = Number(res.headers.get("content-length") ?? "0");
    if (annonce > TAILLE_MAX_REPONSE) throw new ErreurPA("Réponse de la plateforme trop volumineuse", "reponse", false, res.status);
    const contenu = Buffer.from(await res.arrayBuffer());
    if (contenu.length > TAILLE_MAX_REPONSE) throw new ErreurPA("Réponse de la plateforme trop volumineuse", "reponse", false, res.status);
    this.journal(`PA ${req.methode} ${req.chemin} : HTTP ${res.status} en ${Date.now() - debut} ms`);
    return { statut: res.status, type: res.headers.get("content-type") ?? "", contenu };
  }

  /** Appel avec une nouvelle tentative (requêtes rejouables, erreurs techniques seulement). */
  private async appeler(req: P.RequetePA): Promise<Reponse | null> {
    let derniere: ErreurPA | null = null;
    for (let essai = 0; essai < (req.rejouable ? 2 : 1); essai++) {
      if (essai > 0) await this.attente(800);
      try {
        const r = await this.unAppel(req);
        if (r.statut >= 200 && r.statut < 300) return r;
        if (r.statut === 404 && req.absentSi404) return null;
        derniere = traduireStatutHttp(r.statut, detailErreur(r));
      } catch (e) {
        if (!(e instanceof ErreurPA)) throw e;
        derniere = e;
      }
      if (derniere.definitive || derniere.nature === "authentification") break;
    }
    throw derniere ?? new ErreurPA("Plateforme agréée : erreur inconnue", "reponse", false);
  }

  private static json(r: Reponse | null): unknown {
    if (!r || r.contenu.length === 0) return {};
    try {
      return JSON.parse(r.contenu.toString("utf8"));
    } catch {
      throw new ErreurPA("Réponse illisible de la plateforme (JSON attendu)", "reponse", false, r.statut);
    }
  }

  async deposerFacture(depot: DepotFacture): Promise<ResultatDepot> {
    return P.lireReponseDepot(FournisseurHttp.json(await this.appeler(P.requeteDepot(depot))), this.horloge());
  }

  async consulterStatut(identifiant: string): Promise<EtatTransmission> {
    return P.lireReponseStatut(FournisseurHttp.json(await this.appeler(P.requeteStatut(identifiant))), this.horloge());
  }

  async rechercherDestinataire(siren: string): Promise<Destinataire | null> {
    const r = await this.appeler(P.requeteAnnuaire(siren.replace(/\s/g, "")));
    return r ? P.lireReponseAnnuaire(FournisseurHttp.json(r), siren) : null;
  }

  verifierWebhook(corps: string, entetes: Headers, maintenant: Date): void {
    verifierSignature({
      secret: this.secret,
      corps,
      horodatage: entetes.get(P.ENTETES_WEBHOOK.horodatage),
      signature: entetes.get(P.ENTETES_WEBHOOK.signature),
      maintenant,
    });
  }

  interpreterWebhook(corps: string): EvenementWebhook {
    return P.interpreterWebhookPartenaire(corps, this.horloge());
  }

  async telechargerFactureRecue(identifiant: string): Promise<FichierRecu> {
    const r = await this.appeler(P.requeteTelechargement(identifiant));
    if (!r || r.contenu.length === 0) throw new ErreurPA("Fichier de la facture reçue vide", "reponse", false);
    return P.lireTelechargement(r.contenu, r.type, identifiant);
  }

  async repondreFactureRecue(identifiant: string, reponse: ReponseFactureRecue, motif?: string): Promise<void> {
    await this.appeler(P.requeteReponseRecue(identifiant, reponse, motif));
  }

  async declarerEncaissement(identifiant: string, encaissement: { date: string; montant: number }): Promise<EvenementStatut> {
    return P.lireReponseEncaissement(FournisseurHttp.json(await this.appeler(P.requeteEncaissement(identifiant, encaissement))), this.horloge());
  }

  async deposerEReporting(depot: DepotEReporting): Promise<ResultatDepotEReporting> {
    return P.lireReponseDepotEReporting(FournisseurHttp.json(await this.appeler(P.requeteDepotEReporting(depot))), this.horloge());
  }

  async consulterEReporting(identifiant: string): Promise<EtatEReporting> {
    return P.lireReponseStatutEReporting(FournisseurHttp.json(await this.appeler(P.requeteStatutEReporting(identifiant))), this.horloge());
  }
}
