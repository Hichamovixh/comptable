import Link from "next/link";
import type { ReactNode } from "react";
import { Apercu, APERCUS, type ImageApercu } from "@/components/vitrine/Apercu";
import { EnTetePublic } from "@/components/vitrine/EnTetePublic";
import { PiedPublic } from "@/components/vitrine/PiedPublic";
import { ESSAI_JOURS, FACTURE_ELECTRONIQUE, MARQUE, OFFRES } from "@/lib/marque";
import { donneesStructurees, jsonLd, metadonneesPage, prix, prixTTC } from "@/lib/vitrine";

export const metadata = metadonneesPage({
  titre: `${MARQUE.nom} : devis, factures électroniques et comptabilité pour indépendants et TPE`,
  description: `${MARQUE.accroche} Factur-X EN 16931, banque rapprochée, TVA, bilan et export FEC. ${ESSAI_JOURS} jours d'essai gratuit, sans carte bancaire.`,
  chemin: "/",
  titreAbsolu: true,
});

/** Le trajet d'un même dossier, du devis au virement : une vraie séquence, d'où la numérotation. */
const TRAJET = [
  {
    piece: "DE-2026-0002",
    statut: "Accepté",
    titre: "Le devis est accepté en ligne",
    texte: "Votre client ouvre un lien sécurisé, sans créer de compte, et clique sur « Bon pour accord ». Son nom, la date et l'heure sont conservés.",
  },
  {
    piece: "FA-2026-0010",
    statut: "Émise",
    titre: "La facture part en un clic",
    texte: "« Convertir en facture » reprend toutes les lignes. À l'émission : numéro définitif, PDF Factur-X EN 16931 et QR code de virement.",
  },
  {
    piece: "J+3",
    statut: "Relancée",
    titre: "Les relances sont prêtes",
    texte: "Rappel courtois à J+3, relance ferme à J+15, dernier rappel à J+30. Vous envoyez en un clic, ou vous laissez partir automatiquement.",
  },
  {
    piece: "2 400,00 €",
    statut: "Payée",
    titre: "Le virement est rapproché",
    texte: "Vous importez votre relevé : le virement est relié à la facture, qui passe en payée. L'écriture comptable est passée pour vous.",
  },
];

type Rangee = { id?: string; titre: string; texte: string; points: ReactNode[]; image: ImageApercu; note?: string };

const RANGEES: Rangee[] = [
  {
    titre: "Des factures complètes, que vos clients paient plus vite",
    texte: "Mentions obligatoires ajoutées d'après vos paramètres, numérotation continue sans trou, document figé dès l'émission.",
    points: [
      "QR code de virement sur chaque facture : bénéficiaire, IBAN, montant et référence pré-remplis dans l'application bancaire du client.",
      "Client retrouvé dans l'annuaire officiel par son nom ou son SIREN, prestations mémorisées avec leur prix.",
      "Factures récurrentes mensuelles, trimestrielles ou annuelles, factures d'acompte et de solde, avoirs.",
      "Autoliquidation intracommunautaire et export : TVA à 0 % et mention légale ajoutées selon le pays du client.",
      "Envoi par lien sécurisé : vous voyez quand le document a été consulté.",
    ],
    image: APERCUS.facture,
  },
  {
    titre: "Votre banque rapprochée, vos justificatifs lus pour vous",
    texte: "Importez le relevé exporté depuis votre banque : chaque mouvement trouve sa facture ou devient une dépense.",
    points: [
      "Relevés CSV de toutes les banques françaises et fichiers OFX, sans doublon si vous réimportez la même période.",
      "Suggestions par numéro de facture, montant ou fournisseur, rapprochement automatique des cas certains.",
      "Dépense créée en un clic, avec une catégorie devinée à partir de votre historique.",
      "Photo d'un ticket ou PDF d'une facture fournisseur : l'IA lit le fournisseur, la date, le HT, la TVA et le TTC. Rien n'est enregistré sans votre validation.",
    ],
    image: APERCUS.banque,
  },
  {
    titre: "TVA, clôture et FEC sans ressaisie",
    texte: "Les écritures du journal sont générées à chaque facture, encaissement et dépense. Vous arrivez à la clôture avec des comptes tenus.",
    points: [
      "TVA par période pour votre CA3 ou CA12, exigible à l'encaissement ou sur les débits.",
      "Liste de préparation de la clôture : brouillons, banque non rapprochée, justificatifs manquants, impayés anciens.",
      "Immobilisations amorties automatiquement, impôt sur les sociétés estimé, période verrouillée après clôture.",
      "Compte de résultat, bilan simplifié et export FEC (18 colonnes, nom de fichier réglementaire).",
    ],
    image: APERCUS.bilan,
    note: "L'outil prépare vos chiffres : il ne dépose pas vos déclarations. La liasse fiscale reste à établir avec votre expert-comptable ou votre logiciel déclaratif.",
  },
  {
    titre: "Salaire ou dividendes : décidez chiffres en main",
    texte: "Pour les présidents de SASU : le simulateur part de votre bénéfice réel et compare chaque répartition, impôts et cotisations compris.",
    points: [
      "Taux 2026 et hypothèses modifiables, répartition qui maximise votre revenu disponible.",
      "Rappel des droits ouverts par un salaire (retraite, prévoyance) que les dividendes n'ouvrent pas.",
      "Prévision de trésorerie à 90 jours avec alerte de point bas, chiffre d'affaires sur 12 mois comparé à l'année précédente.",
    ],
    image: APERCUS.simulateur,
    note: "Estimations pédagogiques, à valider avec votre expert-comptable avant toute décision.",
  },
];

const AUSSI = [
  ["Plusieurs entreprises", "Un seul compte pour vos différentes sociétés, avec un sélecteur pour passer de l'une à l'autre."],
  ["Indemnités kilométriques", "Journal des trajets, barème fiscal progressif et note de frais mensuelle créée en dépense."],
  ["Équipe et rôles", "Propriétaire, administrateur, membre ou expert-comptable en lecture seule, invités par email."],
  ["Sur téléphone", "Toute l'application s'utilise depuis un navigateur mobile, sans installation."],
];

const FAQ: [string, string][] = [
  ["Faut-il des connaissances en comptabilité ?", "Non. Vous faites des devis et des factures, vous saisissez vos dépenses et vous importez votre relevé : les écritures comptables sont générées automatiquement. Le guide d'aide intégré explique chaque étape."],
  [
    "Est-ce prêt pour la facturation électronique obligatoire ?",
    `Vos factures sont produites au format Factur-X, profil EN 16931, l'un des formats prévus par la réforme. La transmission officielle passe par une plateforme agréée : ${MARQUE.nom} n'en est pas une et s'appuie sur une plateforme agréée partenaire${FACTURE_ELECTRONIQUE.plateformePartenaire ? ` (${FACTURE_ELECTRONIQUE.plateformePartenaire})` : ", raccordement en préparation"}. Voir la section « Facture électronique » ci-dessus.`,
  ],
  ["Combien coûte l'accès de mon expert-comptable ?", "Rien. Vous l'invitez par email depuis l'écran Équipe : il consulte vos données en lecture seule et télécharge votre FEC. S'il suit plusieurs clients, il les retrouve sur un même écran."],
  ["Puis-je me passer d'expert-comptable ?", "Pour la tenue au quotidien, oui. Pour la clôture annuelle et la liasse fiscale, l'outil prépare les chiffres, mais une revue par un professionnel reste recommandée. Il peut partir directement de votre FEC."],
  ["Comment sont lus mes justificatifs ?", "Quand la fonction est activée, la photo ou le PDF déposé est transmis au modèle d'IA Claude (Anthropic) pour en extraire le fournisseur, la date et les montants. Les champs sont pré-remplis et vous validez avant tout enregistrement."],
  ["Où sont hébergées mes données ?", "La base de données et les fichiers sont hébergés dans l'Union européenne. Chaque entreprise est isolée des autres au niveau de la base, et une facture émise ne peut plus être modifiée."],
  ["Que se passe-t-il si j'arrête ?", "L'abonnement est sans engagement. Votre espace passe en lecture seule : vos factures, PDF Factur-X et export FEC restent consultables et téléchargeables."],
];

function Coche() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="mt-1 size-3.5 shrink-0 text-accent">
      <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function Accueil() {
  const pa = FACTURE_ELECTRONIQUE.plateformePartenaire;
  return (
    <div className="min-h-screen overflow-x-clip">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(donneesStructurees()) }} />
      <EnTetePublic />

      <main id="contenu">
        {/* Promesse */}
        <section className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-10 px-4 pb-14 pt-12 sm:pt-16 lg:grid-cols-[minmax(0,11fr)_minmax(0,13fr)] lg:gap-12 lg:pb-20 lg:pt-20">
          <div>
            <h1 className="text-[2.35rem] font-semibold leading-[1.06] tracking-[-0.025em] text-balance sm:text-5xl lg:text-[3.2rem]">
              Faites vos factures. La comptabilité se tient pendant ce temps.
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-discret">
              Devis, factures électroniques, banque, TVA et bilan dans un seul outil, pour les freelances, SASU, EURL et TPE.
              Votre expert-comptable y accède gratuitement.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/inscription" className="btn-primaire px-5 py-3 text-base">
                Commencer l'essai gratuit
              </Link>
              <Link href="/tarifs" className="btn px-5 py-3 text-base">
                Voir les tarifs
              </Link>
            </div>
            <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-discret">
              <li className="flex gap-1.5"><Coche />{ESSAI_JOURS} jours d'essai, sans carte bancaire</li>
              <li className="flex gap-1.5"><Coche />Sans engagement</li>
              <li className="flex gap-1.5"><Coche />Données hébergées dans l'UE</li>
            </ul>
          </div>
          <Apercu image={APERCUS.tableauDeBord} prioritaire sizes="(min-width: 1152px) 660px, (min-width: 1024px) 58vw, 100vw" />
        </section>

        {/* Le trajet d'une facture */}
        <section aria-labelledby="titre-trajet" className="border-y border-bord bg-surface">
          <div className="mx-auto max-w-6xl px-4 py-14 lg:py-16">
            <h2 id="titre-trajet" className="max-w-2xl text-2xl font-semibold tracking-tight sm:text-3xl">
              Du devis au virement, sans rien ressaisir
            </h2>
            <p className="mt-3 max-w-2xl text-discret">Le même dossier client, de la proposition au paiement, tel qu'il avance dans l'application.</p>
            <ol className="relative mt-10 grid gap-8 md:grid-cols-4 md:gap-6">
              <span aria-hidden="true" className="absolute left-[15px] top-4 bottom-4 border-l border-dashed border-bord md:left-4 md:right-4 md:top-[15px] md:bottom-auto md:border-l-0 md:border-t" />
              {TRAJET.map((e, i) => (
                <li key={e.titre} className="etape-animee relative flex gap-4 md:block" style={{ animationDelay: `${i * 140}ms` }}>
                  <span className="relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full border border-accent bg-surface text-sm font-semibold text-accent tabular-nums">
                    {i + 1}
                  </span>
                  <div className="md:mt-4">
                    <p className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium tabular-nums">{e.piece}</span>
                      <span className={`pastille ${i === TRAJET.length - 1 ? "border-succes text-succes" : "text-discret"}`}>{e.statut}</span>
                    </p>
                    <h3 className="mt-2 font-semibold">{e.titre}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-discret">{e.texte}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Fonctionnalités */}
        <section id="fonctionnalites" aria-labelledby="titre-fonctionnalites" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 lg:py-24">
          <h2 id="titre-fonctionnalites" className="max-w-2xl text-2xl font-semibold tracking-tight sm:text-3xl">
            Tout ce qu'il faut pour tenir une petite entreprise
          </h2>
          <p className="mt-3 max-w-2xl text-discret">Captures de l'application, avec les données d'une entreprise de démonstration.</p>

          <div className="mt-12 space-y-20 lg:space-y-28">
            {RANGEES.map((r, i) => (
              <article key={r.titre} className="grid grid-cols-[minmax(0,1fr)] items-center gap-8 lg:grid-cols-2 lg:gap-14">
                <div className={i % 2 === 1 ? "lg:order-2" : undefined}>
                  <h3 className="text-xl font-semibold tracking-tight sm:text-2xl">{r.titre}</h3>
                  <p className="mt-3 text-discret">{r.texte}</p>
                  <ul className="mt-5 space-y-3 text-[0.95rem] leading-relaxed">
                    {r.points.map((p, j) => (
                      <li key={j} className="flex gap-2.5"><Coche />{p}</li>
                    ))}
                  </ul>
                  {r.note && <p className="mt-5 border-l-2 border-bord pl-3 text-sm text-discret">{r.note}</p>}
                </div>
                <div className={`relative ${i % 2 === 1 ? "lg:order-1" : ""} ${i === 0 ? "sm:mr-24 sm:mb-12" : ""}`}>
                  <Apercu image={r.image} sizes="(min-width: 1152px) 540px, (min-width: 1024px) 46vw, 100vw" />
                  {i === 0 && (
                    <Apercu
                      image={APERCUS.mobile}
                      sizes="150px"
                      className="absolute -bottom-12 -right-24 hidden w-[150px] rounded-2xl border-4 border-surface sm:block"
                    />
                  )}
                </div>
              </article>
            ))}
          </div>

          <h3 className="mt-24 text-lg font-semibold">Et aussi</h3>
          <dl className="mt-4 grid gap-x-10 gap-y-5 border-t border-bord pt-6 sm:grid-cols-2 lg:grid-cols-4">
            {AUSSI.map(([t, d]) => (
              <div key={t}>
                <dt className="font-medium">{t}</dt>
                <dd className="mt-1 text-sm text-discret">{d}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Facture électronique */}
        <section id="facture-electronique" aria-labelledby="titre-fe" className="scroll-mt-16 bg-encre text-sur-encre">
          <div className="mx-auto max-w-6xl px-4 py-16 lg:py-20">
            <h2 id="titre-fe" className="max-w-3xl text-2xl font-semibold tracking-tight sm:text-3xl">
              Facture électronique : le calendrier 2026-2027
            </h2>
            <p className="mt-3 max-w-3xl leading-relaxed opacity-85">
              Entre entreprises établies en France, les factures papier et PDF simples laissent place à des factures électroniques
              transmises par une plateforme agréée par l'administration fiscale.
            </p>
            <ol className="mt-10 grid gap-8 md:grid-cols-2">
              <li className="border-l-2 border-sur-encre/40 pl-5">
                <p className="text-sm opacity-80">1er septembre 2026</p>
                <p className="mt-1 text-lg font-semibold">Toutes les entreprises reçoivent</p>
                <p className="mt-2 text-sm leading-relaxed opacity-85">
                  Chaque entreprise doit pouvoir recevoir des factures électroniques. Les grandes entreprises et les ETI doivent aussi les émettre.
                </p>
              </li>
              <li className="border-l-2 border-sur-encre/40 pl-5">
                <p className="text-sm opacity-80">1er septembre 2027</p>
                <p className="mt-1 text-lg font-semibold">Les PME, TPE et micro-entreprises émettent</p>
                <p className="mt-2 text-sm leading-relaxed opacity-85">
                  L'émission devient obligatoire pour toutes les entreprises, avec la transmission des données des ventes aux particuliers et à l'étranger (e-reporting).
                </p>
              </li>
            </ol>
            <div className="mt-12 grid gap-10 border-t border-sur-encre/25 pt-10 md:grid-cols-2">
              <div>
                <h3 className="font-semibold">Déjà prêt dans {MARQUE.nom}</h3>
                <ul className="mt-4 space-y-2.5 text-sm leading-relaxed opacity-90">
                  <li>Factur-X : PDF/A-3 et données XML au profil EN 16931, contrôlés avec les validateurs de référence.</li>
                  <li>Nouvelles mentions : SIREN du client, nature de l'opération (biens, services ou mixte), option pour la TVA sur les débits.</li>
                  <li>Archivage de chaque facture émise, sans modification possible.</li>
                </ul>
              </div>
              <div>
                <h3 className="font-semibold">La transmission officielle</h3>
                <p className="mt-4 text-sm leading-relaxed opacity-90">
                  {MARQUE.nom} n'est pas une plateforme agréée. {pa
                    ? `Il se connecte à ${pa}, plateforme agréée partenaire, pour transmettre et recevoir vos factures électroniques.`
                    : "La transmission et la réception de vos factures électroniques passeront par une plateforme agréée partenaire : ce raccordement est en préparation et sera annoncé dans l'application dès son ouverture."}
                </p>
                <p className="mt-3 text-sm leading-relaxed opacity-90">
                  Calendrier et obligations officiels : rubrique facturation électronique de{" "}
                  <a href="https://www.impots.gouv.fr" className="underline underline-offset-2" rel="noopener">
                    impots.gouv.fr
                  </a>.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Expert-comptable */}
        <section id="expert-comptable" aria-labelledby="titre-ec" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 lg:py-24">
          <h2 id="titre-ec" className="max-w-2xl text-2xl font-semibold tracking-tight sm:text-3xl">
            Votre expert-comptable, invité gratuitement
          </h2>
          <p className="mt-3 max-w-2xl text-discret">
            Il n'attend plus vos pièces : il les consulte. L'accès expert-comptable est en lecture seule et n'entraîne aucun surcoût, quelle que soit l'offre.
          </p>
          <div className="mt-10 grid gap-10 md:grid-cols-2">
            <div>
              <h3 className="font-semibold">Pour vous</h3>
              <ul className="mt-4 space-y-3 text-[0.95rem] leading-relaxed">
                <li className="flex gap-2.5"><Coche />Une invitation par email depuis l'écran Équipe, révocable à tout moment.</li>
                <li className="flex gap-2.5"><Coche />Il voit factures, dépenses et justificatifs, banque, journal et états financiers, sans pouvoir les modifier.</li>
                <li className="flex gap-2.5"><Coche />Plus d'envoi de fichiers en fin d'année : il télécharge lui-même le FEC.</li>
              </ul>
            </div>
            <div>
              <h3 className="font-semibold">Pour le cabinet</h3>
              <ul className="mt-4 space-y-3 text-[0.95rem] leading-relaxed">
                <li className="flex gap-2.5"><Coche />Un espace cabinet qui réunit tous les clients qui l'ont invité.</li>
                <li className="flex gap-2.5"><Coche />Par client : chiffre d'affaires et résultat à date, opérations non rapprochées, dépenses sans justificatif, TVA de la période, état de la clôture.</li>
                <li className="flex gap-2.5"><Coche />Recherche par nom ou SIREN, tri, filtres et export FEC direct pour chaque entreprise.</li>
              </ul>
            </div>
          </div>
        </section>

        {/* Tarifs */}
        <section id="tarifs" aria-labelledby="titre-tarifs" className="scroll-mt-16 border-y border-bord bg-surface">
          <div className="mx-auto max-w-6xl px-4 py-16 lg:py-20">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 id="titre-tarifs" className="text-2xl font-semibold tracking-tight sm:text-3xl">Tarifs</h2>
                <p className="mt-3 max-w-xl text-discret">
                  {ESSAI_JOURS} jours d'essai complet, puis un abonnement mensuel par entreprise, sans engagement. Accès expert-comptable inclus.
                </p>
              </div>
              <Link href="/tarifs" className="text-accent underline-offset-2 hover:underline">
                Détail des offres
              </Link>
            </div>
            <div className="mt-8 grid gap-4 md:grid-cols-2">
              {OFFRES.map((o) => (
                <div key={o.code} className="flex flex-col rounded-xl border border-bord bg-fond p-6">
                  <h3 className="text-lg font-semibold">{o.nom}</h3>
                  <p className="text-sm text-discret">{o.pour}</p>
                  <p className="mt-4">
                    <span className="text-4xl font-semibold tracking-tight tabular-nums">{prix(o.prixMensuelHT)}</span>
                    <span className="text-sm text-discret"> HT par mois</span>
                  </p>
                  <p className="text-xs text-discret">soit {prix(prixTTC(o.prixMensuelHT))} TTC</p>
                  <ul className="mt-5 flex-1 space-y-2 text-sm">
                    {o.inclus.map((x) => (
                      <li key={x} className="flex gap-2"><Coche />{x}</li>
                    ))}
                  </ul>
                  <Link href="/inscription" className="btn-primaire mt-6 py-2.5">
                    Essayer {o.nom} gratuitement
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" aria-labelledby="titre-faq" className="mx-auto max-w-3xl scroll-mt-20 px-4 py-16 lg:py-24">
          <h2 id="titre-faq" className="text-2xl font-semibold tracking-tight sm:text-3xl">Questions fréquentes</h2>
          <div className="mt-8 border-t border-bord">
            {FAQ.map(([q, r]) => (
              <details key={q} className="group border-b border-bord py-4">
                <summary className="flex cursor-pointer list-none items-start justify-between gap-4 font-medium [&::-webkit-details-marker]:hidden">
                  {q}
                  <span aria-hidden="true" className="mt-0.5 text-discret transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 text-[0.95rem] leading-relaxed text-discret">{r}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Appel final */}
        <section aria-labelledby="titre-essai" className="border-t border-bord bg-surface">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-4 py-14 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 id="titre-essai" className="text-2xl font-semibold tracking-tight">Essayez avec vos vraies factures</h2>
              <p className="mt-2 text-discret">
                {ESSAI_JOURS} jours avec toutes les fonctions, sans carte bancaire. Votre SIREN suffit pour pré-remplir votre entreprise.
              </p>
            </div>
            <Link href="/inscription" className="btn-primaire px-5 py-3 text-base">
              Créer mon compte
            </Link>
          </div>
        </section>
      </main>

      <PiedPublic />
    </div>
  );
}
