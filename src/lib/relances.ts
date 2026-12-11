/** Paliers et textes des relances d'impayés (module pur). */
import { dateFr, eur } from "./format";

export type NiveauRelance = 1 | 2 | 3;

export const PALIERS: Record<NiveauRelance, { jours: number; nom: string }> = {
  1: { jours: 3, nom: "Rappel courtois" },
  2: { jours: 15, nom: "Relance ferme" },
  3: { jours: 30, nom: "Dernier rappel avant recouvrement" },
};

export function niveauDu(joursRetard: number): NiveauRelance | 0 {
  if (joursRetard >= PALIERS[3].jours) return 3;
  if (joursRetard >= PALIERS[2].jours) return 2;
  if (joursRetard >= PALIERS[1].jours) return 1;
  return 0;
}

export type InfosRelance = {
  numero: string;
  dateEmission?: string | null;
  echeance: string;
  reste: number;
  entreprise: string;
  lien?: string;
  iban?: string;
  tauxPenalites: string;
  professionnel: boolean;
};

export function sujetRelance(n: NiveauRelance, i: InfosRelance): string {
  if (n === 1) return `Rappel : facture ${i.numero} arrivée à échéance`;
  if (n === 2) return `Relance : facture ${i.numero} impayée`;
  return `Dernier rappel avant recouvrement : facture ${i.numero}`;
}

export function texteRelance(n: NiveauRelance, i: InfosRelance): string {
  const ref = `la facture ${i.numero}${i.dateEmission ? ` du ${dateFr(i.dateEmission)}` : ""}, échue le ${dateFr(i.echeance)}, d'un montant restant dû de ${eur(i.reste)}`;
  const paiement = [i.lien ? `Facture et coordonnées de paiement : ${i.lien}` : "", i.iban ? `Virement : ${i.iban} (référence ${i.numero})` : ""].filter(Boolean);
  const l: string[] = ["Bonjour,", ""];
  if (n === 1) {
    l.push(
      `Sauf erreur de notre part, ${ref} ne nous est pas encore parvenue.`,
      "Il s'agit peut-être d'un simple oubli : pourriez-vous procéder à son règlement ?",
      "Si le paiement a été effectué entre-temps, merci de ne pas tenir compte de ce message.",
    );
  } else if (n === 2) {
    l.push(
      `Malgré notre précédent rappel, ${ref} reste impayée à ce jour.`,
      "Nous vous remercions de procéder à son règlement sous 8 jours.",
      `Nous vous rappelons que tout retard entraîne l'application de pénalités au taux de ${i.tauxPenalites}${i.professionnel ? ", ainsi que d'une indemnité forfaitaire de 40 € pour frais de recouvrement (art. L441-10 du Code de commerce)" : ""}.`,
    );
  } else {
    l.push(
      `Malgré nos relances, ${ref} demeure impayée.`,
      "Sans règlement de votre part sous 8 jours à compter de ce message, nous serons contraints d'engager une procédure de recouvrement, " +
        `avec application des pénalités de retard au taux de ${i.tauxPenalites}${i.professionnel ? " et de l'indemnité forfaitaire de 40 €" : ""}.`,
      "Si vous rencontrez une difficulté, contactez-nous rapidement pour convenir d'un échéancier.",
    );
  }
  if (paiement.length) l.push("", ...paiement);
  l.push("", "Bien cordialement,", i.entreprise);
  return l.join("\n");
}
