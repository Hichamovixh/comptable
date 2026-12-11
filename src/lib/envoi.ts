/** Textes d'envoi des documents (module pur). */
import { dateFr, eur } from "./format";

export type InfosEnvoi = {
  type: "devis" | "facture";
  numero: string;
  avoir?: boolean;
  montantTtc: number;
  echeance?: string | null;
  validiteJusquau?: string | null;
  client: string;
  entreprise: string;
  lien: string;
};

export function sujetEnvoi(i: InfosEnvoi): string {
  if (i.type === "devis") return `Devis ${i.numero} — ${i.entreprise}`;
  return `${i.avoir ? "Avoir" : "Facture"} ${i.numero} — ${i.entreprise}`;
}

export function corpsEnvoi(i: InfosEnvoi): string {
  const lignes = ["Bonjour,", ""];
  if (i.type === "devis") {
    lignes.push(
      `Veuillez trouver notre devis ${i.numero} d'un montant de ${eur(i.montantTtc)}${i.validiteJusquau ? `, valable jusqu'au ${dateFr(i.validiteJusquau)}` : ""}.`,
      "",
      "Vous pouvez le consulter et nous donner votre accord en ligne :",
      i.lien,
    );
  } else {
    lignes.push(
      `Veuillez trouver ${i.avoir ? "notre avoir" : "notre facture"} ${i.numero} d'un montant de ${eur(i.montantTtc)}${!i.avoir && i.echeance ? `, à régler avant le ${dateFr(i.echeance)}` : ""}.`,
      "",
      "Consultation et téléchargement (PDF au format électronique Factur-X) :",
      i.lien,
    );
  }
  lignes.push("", "Je reste à votre disposition pour toute question.", "", "Bien cordialement,", i.entreprise);
  return lignes.join("\n");
}
