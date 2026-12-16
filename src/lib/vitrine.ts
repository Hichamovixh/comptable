/** Site public : adresse canonique, métadonnées, prix affichés et données structurées (module pur). */
import type { Metadata } from "next";
import { MARQUE, OFFRES, TAUX_TVA_ABONNEMENT } from "./marque";

/**
 * Adresse publique utilisée pour les liens canoniques, le sitemap et l'Open Graph.
 * Repli sur localhost quand NEXT_PUBLIC_SITE_URL est absente ou invalide (build d'intégration continue) :
 * l'application elle-même exige la variable en production (voir adresse-site.ts).
 */
export function urlSite(valeur: string | undefined = process.env.NEXT_PUBLIC_SITE_URL): URL {
  const brute = valeur?.trim();
  if (brute) {
    try {
      const url = new URL(brute.replace(/\/+$/, ""));
      if (url.protocol === "https:" || url.protocol === "http:") return url;
    } catch {
      // repli ci-dessous
    }
  }
  return new URL("http://localhost:3000");
}

/** Adresse absolue d'un chemin du site (« /tarifs » → « https://domaine/tarifs »). */
export function urlAbsolue(chemin: string, base: URL = urlSite()): string {
  const racine = base.href.replace(/\/+$/, "");
  return chemin === "/" ? `${racine}/` : `${racine}${chemin.startsWith("/") ? chemin : `/${chemin}`}`;
}

const fmtEntier = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const fmtCentimes = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** « 12 € », « 14,40 € » : sans décimales pour un montant rond. */
export function prix(montant: number): string {
  const arrondi = Math.round(montant * 100) / 100;
  return Number.isInteger(arrondi) ? fmtEntier.format(arrondi) : fmtCentimes.format(arrondi);
}

export function prixTTC(ht: number): number {
  return Math.round(ht * (1 + TAUX_TVA_ABONNEMENT) * 100) / 100;
}

/** Données structurées schema.org de l'application : offres réelles, aucune note ni aucun avis. */
export function donneesStructurees(base: URL = urlSite()) {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: MARQUE.nom,
    description: MARQUE.accroche,
    url: urlAbsolue("/", base),
    applicationCategory: "BusinessApplication",
    applicationSubCategory: "Logiciel de facturation et de comptabilité",
    operatingSystem: "Web",
    inLanguage: "fr-FR",
    image: urlAbsolue("/opengraph-image", base),
    offers: OFFRES.map((o) => ({
      "@type": "Offer",
      name: o.nom,
      description: o.pour,
      price: o.prixMensuelHT.toFixed(2),
      priceCurrency: "EUR",
      url: urlAbsolue("/tarifs", base),
      priceSpecification: {
        "@type": "UnitPriceSpecification",
        price: o.prixMensuelHT.toFixed(2),
        priceCurrency: "EUR",
        valueAddedTaxIncluded: false,
        unitText: "mois",
        referenceQuantity: { "@type": "QuantitativeValue", value: 1, unitCode: "MON" },
      },
    })),
  };
}

/** Sérialisation sûre pour une balise <script type="application/ld+json"> (aucun « < » brut). */
export function jsonLd(donnees: unknown): string {
  return JSON.stringify(donnees).replace(/</g, "\\u003c");
}

/**
 * Métadonnées d'une page publique : titre, description, lien canonique et Open Graph
 * (image générée par app/opengraph-image.tsx, déclarée explicitement car un objet openGraph de page remplace celui du parent).
 */
export function metadonneesPage(p: { titre: string; description: string; chemin: string; titreAbsolu?: boolean }): Metadata {
  return {
    title: p.titreAbsolu ? { absolute: p.titre } : p.titre,
    description: p.description,
    alternates: { canonical: p.chemin },
    robots: { index: true, follow: true },
    openGraph: {
      type: "website",
      locale: "fr_FR",
      siteName: MARQUE.nom,
      title: p.titreAbsolu ? p.titre : `${p.titre} · ${MARQUE.nom}`,
      description: p.description,
      url: p.chemin,
      images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: `${MARQUE.nom} : ${MARQUE.accroche}` }],
    },
  };
}
