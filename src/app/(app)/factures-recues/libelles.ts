/** Libellés et couleurs du statut de traitement d'une facture reçue. */
export type StatutTraitement = "a_traiter" | "acceptee" | "refusee";

export const LIBELLES_TRAITEMENT: Record<StatutTraitement, string> = {
  a_traiter: "À traiter",
  acceptee: "Acceptée",
  refusee: "Refusée",
};

export const COULEURS_TRAITEMENT: Record<StatutTraitement, string> = {
  a_traiter: "border-accent text-accent",
  acceptee: "border-succes text-succes",
  refusee: "border-danger text-danger",
};
