import "server-only";
import { FournisseurHttp } from "./http";
import { SimulateurPA } from "./simulateur";
import { ErreurPA, type FournisseurPA } from "./types";

/**
 * Choix du fournisseur de plateforme agréée, d'après les variables SERVEUR (jamais NEXT_PUBLIC_) :
 *   PA_FOURNISSEUR     « simulateur », ou le nom du partenaire (ex. « iopole ») pour le client HTTP ;
 *                      absent : simulateur hors production et en CI, aucun raccordement en production.
 *   PA_API_URL         URL de base de l'API du partenaire (https://…)
 *   PA_API_KEY         clé d'API du partenaire
 *   PA_WEBHOOK_SECRET  secret partagé de signature des webhooks (obligatoire pour recevoir)
 *   PA_LIBELLE         nom affiché (facultatif)
 *   PA_DELAI_MS        délai maximal d'un appel (facultatif, 15000 par défaut)
 */
export type EtatConfigurationPA =
  | { configure: true; fournisseur: FournisseurPA }
  | { configure: false; raison: string };

export function configurationPA(): EtatConfigurationPA {
  const choisi = (process.env.PA_FOURNISSEUR ?? "").trim().toLowerCase();
  const production = process.env.NODE_ENV === "production" && !process.env.CI;
  const nom = choisi || (production ? "" : "simulateur");
  const secretWebhook = process.env.PA_WEBHOOK_SECRET ?? "";
  if (!nom) {
    return { configure: false, raison: "Raccordement à la plateforme agréée non configuré (PA_FOURNISSEUR, PA_API_URL, PA_API_KEY)" };
  }
  if (nom === "simulateur") return { configure: true, fournisseur: new SimulateurPA({ secretWebhook }) };
  try {
    const delai = Number(process.env.PA_DELAI_MS ?? "");
    return {
      configure: true,
      fournisseur: new FournisseurHttp({
        nom,
        libelle: (process.env.PA_LIBELLE ?? "").trim().slice(0, 80) || nom,
        urlApi: process.env.PA_API_URL ?? "",
        cleApi: process.env.PA_API_KEY ?? "",
        secretWebhook,
        delaiMs: Number.isFinite(delai) && delai >= 1000 && delai <= 60_000 ? delai : undefined,
      }),
    };
  } catch (e) {
    return { configure: false, raison: e instanceof ErreurPA ? e.message : "Configuration de la plateforme agréée invalide" };
  }
}

/** Fournisseur configuré ; lève une erreur lisible sinon. */
export function fournisseurPA(): FournisseurPA {
  const c = configurationPA();
  if (!c.configure) throw new ErreurPA(c.raison, "configuration", true);
  return c.fournisseur;
}

export function webhookConfigure(): boolean {
  return Boolean(process.env.PA_WEBHOOK_SECRET);
}
