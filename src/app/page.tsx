import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { MARQUE, OFFRES } from "@/lib/marque";

export const metadata: Metadata = {
  title: `${MARQUE.nom} — Devis, factures électroniques et comptabilité pour indépendants`,
  description: MARQUE.accroche,
  robots: { index: true, follow: true },
};

const POINTS = [
  { titre: "Devis et factures en 1 minute", texte: "Client retrouvé dans l'annuaire officiel, prestations mémorisées avec leur prix, reprise de la dernière facture en un clic." },
  { titre: "Facture électronique 2026-2027", texte: "Factur-X au format européen EN 16931, validé par les outils de référence, archivé sans modification possible." },
  { titre: "Banque rapprochée", texte: "Importez votre relevé : les virements sont reliés à vos factures, les prélèvements deviennent des dépenses catégorisées." },
  { titre: "TVA prête à déclarer", texte: "Montants par taux pour votre CA3 ou CA12, à l'encaissement ou sur les débits." },
  { titre: "Bilan et export FEC", texte: "Compte de résultat, bilan, checklist de clôture et fichier FEC pour votre expert-comptable." },
  { titre: "Votre comptable invité", texte: "Accès en lecture seule pour votre expert-comptable : il récupère tout sans vous demander de pièces." },
];

const FAQ: [string, string][] = [
  ["Faut-il des connaissances en comptabilité ?", "Non. Vous faites des devis, des factures et vous importez votre relevé : les écritures comptables sont générées automatiquement."],
  ["Est-ce conforme à la facturation électronique obligatoire ?", "Les factures sont produites au format Factur-X EN 16931, accepté par la réforme. La transmission via une plateforme agréée partenaire arrive avant l'obligation d'émission de septembre 2027."],
  ["Puis-je me passer d'expert-comptable ?", "Pour la tenue au quotidien, oui. Pour la clôture annuelle et la liasse fiscale, l'outil vous prépare tout, mais nous recommandons une revue par un professionnel, qui peut partir directement de votre FEC."],
  ["Mes données sont-elles en sécurité ?", "Hébergement dans l'Union européenne, accès isolé par entreprise, factures émises non modifiables. Vos données restent consultables et exportables même sans abonnement."],
  ["Puis-je arrêter quand je veux ?", "Oui, sans engagement. Vous gardez l'accès en lecture et l'export de vos factures et de votre FEC."],
];

export default async function Accueil() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const connecte = Boolean(data?.claims?.sub);

  return (
    <div className="min-h-screen">
      <header className="border-b border-bord bg-surface">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
          <span className="text-lg font-semibold">{MARQUE.nom}</span>
          <nav className="ml-auto flex items-center gap-3 text-sm">
            <a href="#fonctionnalites" className="hidden text-discret hover:text-texte sm:inline">Fonctionnalités</a>
            <a href="#tarifs" className="hidden text-discret hover:text-texte sm:inline">Tarifs</a>
            {connecte ? (
              <Link href="/tableau-de-bord" className="btn-primaire">Mon espace</Link>
            ) : (
              <>
                <Link href="/login" className="text-discret hover:text-texte">Connexion</Link>
                <Link href="/inscription" className="btn-primaire">Essai gratuit</Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-4xl px-4 py-16 text-center sm:py-24">
          <p className="mb-3 text-sm font-medium text-accent">Prêt pour la facture électronique obligatoire</p>
          <h1 className="text-3xl font-semibold leading-tight sm:text-5xl">Votre facturation et votre comptabilité, sans y passer vos soirées.</h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-discret">{MARQUE.accroche} Pensé pour les SASU, EURL, SARL et entrepreneurs individuels.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href={connecte ? "/tableau-de-bord" : "/inscription"} className="btn-primaire px-5 py-2.5 text-base">
              {connecte ? "Ouvrir mon espace" : "Essayer 30 jours gratuitement"}
            </Link>
            <a href="#tarifs" className="btn px-5 py-2.5 text-base">Voir les tarifs</a>
          </div>
          <p className="mt-3 text-xs text-discret">Sans carte bancaire · Sans engagement · Données hébergées dans l'UE</p>
        </section>

        <section id="fonctionnalites" className="border-y border-bord bg-surface py-16">
          <div className="mx-auto grid max-w-6xl gap-6 px-4 sm:grid-cols-2 lg:grid-cols-3">
            {POINTS.map((p) => (
              <div key={p.titre}>
                <h2 className="font-semibold">{p.titre}</h2>
                <p className="mt-1 text-sm text-discret">{p.texte}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="tarifs" className="mx-auto max-w-4xl px-4 py-16">
          <h2 className="text-center text-2xl font-semibold">Tarifs simples</h2>
          <p className="mt-2 text-center text-sm text-discret">30 jours d'essai complet, puis un abonnement par entreprise. Prix hors taxes.</p>
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            {OFFRES.map((o) => (
              <div key={o.code} className="carte flex flex-col">
                <h3 className="text-lg font-semibold">{o.nom}</h3>
                <p className="text-sm text-discret">{o.pour}</p>
                <p className="my-3 text-3xl font-semibold">{o.prixMensuelHT} €<span className="text-sm font-normal text-discret"> HT / mois</span></p>
                <ul className="flex-1 space-y-1 text-sm">{o.inclus.map((x) => <li key={x}>✓ {x}</li>)}</ul>
                <Link href={connecte ? "/abonnement" : "/inscription"} className="btn-primaire mt-5">Commencer</Link>
              </div>
            ))}
          </div>
        </section>

        <section className="border-t border-bord bg-surface py-16">
          <div className="mx-auto max-w-3xl px-4">
            <h2 className="mb-6 text-center text-2xl font-semibold">Questions fréquentes</h2>
            <div className="space-y-2">
              {FAQ.map(([q, r]) => (
                <details key={q} className="carte">
                  <summary className="cursor-pointer font-medium">{q}</summary>
                  <p className="mt-2 text-sm text-discret">{r}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-bord">
        <div className="mx-auto flex max-w-6xl flex-wrap gap-4 px-4 py-6 text-sm text-discret">
          <span>© {MARQUE.nom}</span>
          <Link href="/legal/mentions-legales" className="hover:text-texte">Mentions légales</Link>
          <Link href="/legal/conditions" className="hover:text-texte">Conditions générales</Link>
          <Link href="/legal/confidentialite" className="hover:text-texte">Confidentialité</Link>
          <a href={`mailto:${MARQUE.emailSupport}`} className="hover:text-texte">Contact</a>
        </div>
      </footer>
    </div>
  );
}
