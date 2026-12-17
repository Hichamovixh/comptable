/**
 * Simulateur de plateforme agréée : déterministe, sans réseau ni état. Fournisseur par défaut hors
 * production et en CI. Module pur.
 *
 * Cycle de vie (l'identifiant porte l'heure du dépôt ; le statut se déduit du temps écoulé) :
 *   déposée → émise (+1 min) → reçue (+2 min) → mise à disposition (+5 min) → approuvée (+1 h)
 *   puis « encaissée » quand l'encaissement est déclaré.
 * Règles déterministes pour tester les cas d'erreur :
 *   - montant TTC finissant par ,13 € : facture refusée par le client (au lieu d'approuvée) ;
 *   - montant TTC finissant par ,66 € : facture rejetée par la plateforme (+1 min) ;
 *   - SIREN destinataire commençant par 999 : absent de l'annuaire (dépôt refusé) ;
 *   - fichier sans XML Factur-X : dépôt refusé.
 * E-reporting : déclaration déposée puis acceptée (+2 min) ; montant HT total finissant par ,66 € :
 *   rejetée (+2 min) ; période non terminée, SIREN invalide ou format inconnu : dépôt refusé.
 */
import { createHash } from "node:crypto";
import { FORMAT_EREPORTING } from "../ereporting/calcul";
import { fichierDemonstration, identifiantDemonstration, lireIdentifiantDemonstration, MODELES_DEMONSTRATION } from "./demonstration";
import { interpreterEvenementGenerique } from "./evenement-generique";
import { extraireXmlFacturX } from "./extraction-pdf";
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
  type StatutPA,
} from "./types";

export type DelaisSimulateur = { emise: number; recue: number; miseADisposition: number; decision: number; rejet: number; ereporting: number };

/** Délais en secondes après le dépôt. */
export const DELAIS_PAR_DEFAUT: DelaisSimulateur = { emise: 60, recue: 120, miseADisposition: 300, decision: 3600, rejet: 60, ereporting: 120 };

type Issue = "A" | "R" | "X";

const RE_IDENTIFIANT = /^SIM-([0-9a-z]{6,12})-([ARX])-([0-9a-f]{8})$/;
const RE_IDENTIFIANT_ER = /^SIMER-([0-9a-z]{6,12})-([AX])-([0-9a-f]{8})$/;

export type OptionsSimulateur = {
  secretWebhook?: string;
  horloge?: () => Date;
  delais?: Partial<DelaisSimulateur>;
};

export class SimulateurPA implements FournisseurPA {
  readonly nom = "simulateur";
  readonly libelle = "Simulateur (aucune facture réellement transmise)";
  readonly simulation = true;
  private readonly secret: string;
  private readonly horloge: () => Date;
  private readonly delais: DelaisSimulateur;

  constructor(options: OptionsSimulateur = {}) {
    this.secret = options.secretWebhook ?? "";
    this.horloge = options.horloge ?? (() => new Date());
    this.delais = { ...DELAIS_PAR_DEFAUT, ...options.delais };
  }

  private static issue(montantTtc: number): Issue {
    const centimes = Math.round(Math.abs(montantTtc) * 100) % 100;
    return centimes === 13 ? "R" : centimes === 66 ? "X" : "A";
  }

  private static lireIdentifiant(identifiant: string): { depot: Date; issue: Issue } {
    const m = RE_IDENTIFIANT.exec(identifiant);
    if (!m) throw new ErreurPA("Facture inconnue de la plateforme (simulateur)", "introuvable", true, 404);
    return { depot: new Date(parseInt(m[1], 36)), issue: m[2] as Issue };
  }

  async deposerFacture(depot: DepotFacture): Promise<ResultatDepot> {
    if (!/^\d{9}$/.test(depot.destinataire.siren) || depot.destinataire.siren.startsWith("999")) {
      throw new ErreurPA(`Destinataire ${depot.destinataire.siren || "sans SIREN"} absent de l'annuaire`, "validation", true, 422);
    }
    if (!/^\d{9}$/.test(depot.emetteur.siren)) throw new ErreurPA("SIREN de l'émetteur invalide", "validation", true, 422);
    try {
      extraireXmlFacturX(depot.fichier.contenu);
    } catch (e) {
      throw new ErreurPA(`Fichier refusé : ${e instanceof Error ? e.message : "Factur-X invalide"}`, "validation", true, 422);
    }
    const maintenant = this.horloge();
    const empreinte = createHash("sha256").update(`${depot.idempotence}|${depot.numero}|${depot.emetteur.siren}`).digest("hex").slice(0, 8);
    const identifiant = `SIM-${maintenant.getTime().toString(36)}-${SimulateurPA.issue(depot.montantTtc)}-${empreinte}`;
    return { identifiant, statut: "deposee", le: maintenant.toISOString() };
  }

  /** Historique théorique à l'instant présent (statuts dont l'échéance est passée). */
  async consulterStatut(identifiant: string): Promise<EtatTransmission> {
    const { depot, issue } = SimulateurPA.lireIdentifiant(identifiant);
    const d = this.delais;
    const etapes: { statut: StatutPA; apres: number; message?: string }[] =
      issue === "X"
        ? [
            { statut: "deposee", apres: 0 },
            { statut: "rejetee", apres: d.rejet, message: "Rejet simulé : contrôle de conformité de la plateforme (montant en ,66 €)" },
          ]
        : [
            { statut: "deposee", apres: 0 },
            { statut: "emise", apres: d.emise },
            { statut: "recue", apres: d.recue },
            { statut: "mise_a_disposition", apres: d.miseADisposition },
            issue === "R"
              ? { statut: "refusee", apres: d.decision, message: "Refus simulé du client (montant en ,13 €)" }
              : { statut: "approuvee", apres: d.decision },
          ];
    const ecoule = (this.horloge().getTime() - depot.getTime()) / 1000;
    const historique: EvenementStatut[] = etapes
      .filter((e) => e.apres <= Math.max(0, ecoule))
      .map((e) => ({
        statut: e.statut,
        le: new Date(depot.getTime() + e.apres * 1000).toISOString(),
        ...(e.message ? { message: e.message } : {}),
      }));
    const dernier = historique[historique.length - 1];
    return { statut: dernier.statut, le: dernier.le, ...(dernier.message ? { message: dernier.message } : {}), historique };
  }

  async rechercherDestinataire(siren: string): Promise<Destinataire | null> {
    const s = siren.replace(/\s/g, "");
    if (!/^\d{9}$/.test(s)) throw new ErreurPA("SIREN invalide (9 chiffres)", "validation", true);
    if (s.startsWith("999")) return null;
    return { siren: s, nom: `Entreprise ${s}`, adresse: s, plateforme: "Plateforme simulée" };
  }

  verifierWebhook(corps: string, entetes: Headers, maintenant: Date): void {
    verifierSignature({
      secret: this.secret,
      corps,
      horodatage: entetes.get("x-pa-horodatage"),
      signature: entetes.get("x-pa-signature"),
      maintenant,
    });
  }

  interpreterWebhook(corps: string): EvenementWebhook {
    return interpreterEvenementGenerique(corps, this.horloge());
  }

  async telechargerFactureRecue(identifiant: string): Promise<FichierRecu> {
    const info = lireIdentifiantDemonstration(identifiant);
    if (!info) throw new ErreurPA("Facture reçue inconnue (simulateur)", "introuvable", true, 404);
    return fichierDemonstration(identifiant, { nom: "" });
  }

  async repondreFactureRecue(identifiant: string, reponse: ReponseFactureRecue, motif?: string): Promise<void> {
    if (!lireIdentifiantDemonstration(identifiant)) throw new ErreurPA("Facture reçue inconnue (simulateur)", "introuvable", true, 404);
    if (reponse === "refusee" && !motif?.trim()) throw new ErreurPA("Motif du refus requis", "validation", true, 422);
  }

  async declarerEncaissement(identifiant: string, encaissement: { date: string; montant: number }): Promise<EvenementStatut> {
    const { issue } = SimulateurPA.lireIdentifiant(identifiant);
    if (issue === "X") throw new ErreurPA("Facture rejetée : encaissement non déclarable", "conflit", true, 409);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(encaissement.date) || !(encaissement.montant > 0)) {
      throw new ErreurPA("Encaissement invalide", "validation", true, 422);
    }
    return { statut: "encaissee", le: this.horloge().toISOString(), message: `Encaissement de ${encaissement.montant.toFixed(2)} € le ${encaissement.date}` };
  }

  async deposerEReporting(d: DepotEReporting): Promise<ResultatDepotEReporting> {
    if (!/^\d{9}$/.test(d.declarant.siren)) throw new ErreurPA("SIREN du déclarant invalide", "validation", true, 422);
    if (d.donnees.format !== FORMAT_EREPORTING) throw new ErreurPA("Format des données d'e-reporting non reconnu", "validation", true, 422);
    if (d.flux !== "transactions" && d.flux !== "paiements") throw new ErreurPA("Flux d'e-reporting inconnu", "validation", true, 422);
    const maintenant = this.horloge();
    const jour = maintenant.toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.periode.debut) || !/^\d{4}-\d{2}-\d{2}$/.test(d.periode.fin) || d.periode.fin < d.periode.debut) {
      throw new ErreurPA("Période d'e-reporting invalide", "validation", true, 422);
    }
    if (d.periode.fin >= jour) throw new ErreurPA("Période d'e-reporting non terminée", "validation", true, 422);
    const totaux = d.donnees.totaux as { montant_ht?: unknown } | undefined;
    const ht = typeof totaux?.montant_ht === "number" ? totaux.montant_ht : 0;
    const issue = Math.round(Math.abs(ht) * 100) % 100 === 66 ? "X" : "A";
    const empreinte = createHash("sha256").update(`${d.idempotence}|${d.version}|${d.declarant.siren}|${d.flux}|${d.periode.debut}`).digest("hex").slice(0, 8);
    return { identifiant: `SIMER-${maintenant.getTime().toString(36)}-${issue}-${empreinte}`, statut: "deposee", le: maintenant.toISOString() };
  }

  async consulterEReporting(identifiant: string): Promise<EtatEReporting> {
    const m = RE_IDENTIFIANT_ER.exec(identifiant);
    if (!m) throw new ErreurPA("Déclaration inconnue de la plateforme (simulateur)", "introuvable", true, 404);
    const depot = new Date(parseInt(m[1], 36));
    const historique: EtatEReporting["historique"] = [{ statut: "deposee", le: depot.toISOString() }];
    if ((this.horloge().getTime() - depot.getTime()) / 1000 >= this.delais.ereporting) {
      const le = new Date(depot.getTime() + this.delais.ereporting * 1000).toISOString();
      historique.push(
        m[2] === "X"
          ? { statut: "rejetee", le, message: "Rejet simulé : contrôle de cohérence de l'administration (montant HT en ,66 €)" }
          : { statut: "acceptee", le },
      );
    }
    const dernier = historique[historique.length - 1];
    return { statut: dernier.statut, le: dernier.le, ...(dernier.message ? { message: dernier.message } : {}), historique };
  }

  /** Événements « facture reçue » de démonstration pour un destinataire (sans fichier : téléchargé ensuite). */
  evenementsDemonstration(sirenDestinataire: string, jour: string): EvenementWebhook[] {
    if (!/^\d{9}$/.test(sirenDestinataire)) throw new ErreurPA("SIREN de l'entreprise requis (Paramètres)", "validation", true);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(jour)) throw new ErreurPA("Date invalide", "validation", true);
    return MODELES_DEMONSTRATION.map((_, i) => {
      const identifiant = identifiantDemonstration(jour, i, sirenDestinataire);
      return { type: "facture_recue" as const, id: `demo-${identifiant}`, identifiant, destinataire: sirenDestinataire, fichier: null };
    });
  }
}
