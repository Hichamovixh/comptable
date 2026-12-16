import Image from "next/image";

export type ImageApercu = { src: string; largeur: number; hauteur: number; alt: string };

/** Capture réelle de l'application, encadrée. Chargement différé sauf pour l'image principale. */
export function Apercu({ image, sizes, prioritaire = false, className = "" }: { image: ImageApercu; sizes: string; prioritaire?: boolean; className?: string }) {
  return (
    <div className={`overflow-hidden rounded-xl border border-bord bg-surface shadow-[0_24px_48px_-28px_rgba(13,27,61,0.45)] ${className}`}>
      <Image
        src={image.src}
        width={image.largeur}
        height={image.hauteur}
        alt={image.alt}
        sizes={sizes}
        loading={prioritaire ? "eager" : "lazy"}
        fetchPriority={prioritaire ? "high" : "auto"}
        className="block h-auto w-full"
      />
    </div>
  );
}

export const APERCUS = {
  tableauDeBord: {
    src: "/apercus/tableau-de-bord.webp",
    largeur: 1600,
    hauteur: 1089,
    alt: "Tableau de bord : chiffre d'affaires, charges, résultat estimé, trésorerie, factures en retard, TVA du trimestre et graphique du chiffre d'affaires sur 12 mois.",
  },
  facture: {
    src: "/apercus/facture-qr-code.webp",
    largeur: 1200,
    hauteur: 694,
    alt: "Bas d'une facture : ligne de prestation, totaux HT, TVA et TTC, QR code « Payer par virement » et mentions légales (pénalités de retard, indemnité de 40 €, IBAN, SIREN, RCS, TVA).",
  },
  mobile: {
    src: "/apercus/mobile-facture.webp",
    largeur: 600,
    hauteur: 1022,
    alt: "Facture en retard affichée sur téléphone, avec les boutons Envoyer, Télécharger (Factur-X), Dupliquer et Créer un avoir.",
  },
  banque: {
    src: "/apercus/banque-rapprochement.webp",
    largeur: 1440,
    hauteur: 680,
    alt: "Écran Banque : solde comptable, import d'un relevé CSV ou OFX, rapprochement automatique et opérations à traiter avec leurs suggestions.",
  },
  bilan: {
    src: "/apercus/bilan-cloture.webp",
    largeur: 1440,
    hauteur: 1123,
    alt: "États financiers : liste de préparation de la clôture, compte de résultat et bilan équilibré de l'exercice.",
  },
  simulateur: {
    src: "/apercus/simulateur-remuneration.webp",
    largeur: 1440,
    hauteur: 850,
    alt: "Simulateur salaire ou dividendes : bénéfice, part versée en salaire, revenu disponible après impôts et répartition qui le maximise.",
  },
} satisfies Record<string, ImageApercu>;
