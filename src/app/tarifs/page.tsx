import Link from "next/link";
import { EnTetePublic } from "@/components/vitrine/EnTetePublic";
import { PiedPublic } from "@/components/vitrine/PiedPublic";
import { ESSAI_JOURS, MARQUE, OFFRES, type CodeOffre } from "@/lib/marque";
import { metadonneesPage, prix, prixTTC } from "@/lib/vitrine";

const prixDepart = Math.min(...OFFRES.map((o) => o.prixMensuelHT));

export const metadata = metadonneesPage({
  titre: "Tarifs",
  description: `${MARQUE.nom} à partir de ${prix(prixDepart)} HT par mois et par entreprise, sans engagement. ${ESSAI_JOURS} jours d'essai gratuit sans carte bancaire, accès expert-comptable inclus.`,
  chemin: "/tarifs",
});

type Cellule = boolean | string;

/** Comparatif : seules les lignes qui différencient les offres, plus les points que l'on nous demande le plus. */
const COMPARATIF: { libelle: string; valeurs: Record<CodeOffre, Cellule> }[] = [
  { libelle: "Devis, factures, avoirs et acomptes", valeurs: { solo: "Illimités", pro: "Illimités" } },
  { libelle: "Factur-X EN 16931 et QR code de virement", valeurs: { solo: true, pro: true } },
  { libelle: "Relances et factures récurrentes", valeurs: { solo: true, pro: true } },
  { libelle: "Import bancaire CSV / OFX et rapprochement", valeurs: { solo: true, pro: true } },
  { libelle: "Lecture des justificatifs par IA", valeurs: { solo: true, pro: true } },
  { libelle: "TVA, clôture, bilan et export FEC", valeurs: { solo: true, pro: true } },
  { libelle: "Simulateur salaire / dividendes, trésorerie à 90 jours", valeurs: { solo: true, pro: true } },
  { libelle: "Utilisateurs", valeurs: { solo: "1", pro: "Illimités" } },
  { libelle: "Accès expert-comptable (lecture seule)", valeurs: { solo: "Gratuit", pro: "Gratuit" } },
  { libelle: "Rôles administrateur et membre", valeurs: { solo: false, pro: true } },
  { libelle: "Support", valeurs: { solo: "Par email", pro: "Prioritaire" } },
];

const QUESTIONS: [string, string][] = [
  [
    "Comment se passe l'essai gratuit ?",
    `Chaque entreprise créée dispose de ${ESSAI_JOURS} jours avec toutes les fonctions, sans moyen de paiement. À la fin de l'essai sans abonnement, l'espace passe en lecture seule : rien n'est supprimé, vous souscrivez quand vous voulez pour reprendre la saisie.`,
  ],
  [
    "Mon expert-comptable doit-il payer ?",
    "Non. L'accès expert-comptable est inclus dans les deux offres et ne compte pas comme un utilisateur. S'il suit plusieurs de ses clients, il les retrouve tous dans son espace cabinet.",
  ],
  [
    "J'ai plusieurs sociétés : combien d'abonnements ?",
    "Un abonnement par entreprise. Un seul compte suffit pour passer de l'une à l'autre, et chaque nouvelle entreprise commence par son propre essai gratuit.",
  ],
  [
    "Comment payer et résilier ?",
    "Le paiement est mensuel et d'avance, sur la page de paiement sécurisée de Stripe. Depuis l'écran Abonnement, vous changez d'offre, de moyen de paiement, téléchargez vos factures ou résiliez : la résiliation prend effet à la fin du mois payé.",
  ],
  [
    "Et si je résilie, que deviennent mes données ?",
    "Votre espace reste accessible en lecture : factures, PDF Factur-X, justificatifs et export FEC restent téléchargeables. Vous pouvez aussi demander l'export complet ou la suppression de vos données.",
  ],
];

function Marque({ v }: { v: Cellule }) {
  if (v === true)
    return (
      <>
        <svg aria-hidden="true" viewBox="0 0 16 16" className="mx-auto size-4 text-accent">
          <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="sr-only">Inclus</span>
      </>
    );
  if (v === false)
    return (
      <>
        <span aria-hidden="true" className="text-discret">–</span>
        <span className="sr-only">Non inclus</span>
      </>
    );
  return <>{v}</>;
}

export default function PageTarifs() {
  return (
    <div className="min-h-screen overflow-x-clip">
      <EnTetePublic />
      <main id="contenu">
        <section className="mx-auto max-w-6xl px-4 pb-12 pt-12 sm:pt-16">
          <h1 className="max-w-3xl text-[2.25rem] font-semibold leading-[1.08] tracking-[-0.02em] text-balance sm:text-5xl">
            Un prix par entreprise, toutes les fonctions incluses
          </h1>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-discret">
            {ESSAI_JOURS} jours d'essai gratuit sans carte bancaire, puis un abonnement mensuel sans engagement.
            L'accès de votre expert-comptable est toujours gratuit.
          </p>

          <div className="mt-10 grid gap-5 md:grid-cols-2">
            {OFFRES.map((o) => (
              <section key={o.code} aria-labelledby={`offre-${o.code}`} className="flex flex-col rounded-xl border border-bord bg-surface p-6 sm:p-8">
                <h2 id={`offre-${o.code}`} className="text-xl font-semibold">{o.nom}</h2>
                <p className="mt-1 text-discret">{o.pour}</p>
                <p className="mt-6">
                  <span className="text-5xl font-semibold tracking-tight tabular-nums">{prix(o.prixMensuelHT)}</span>
                  <span className="text-discret"> HT par mois</span>
                </p>
                <p className="mt-1 text-sm text-discret">soit {prix(prixTTC(o.prixMensuelHT))} TTC, par entreprise</p>
                <ul className="mt-6 flex-1 space-y-2.5">
                  {o.inclus.map((x) => (
                    <li key={x} className="flex gap-2.5">
                      <svg aria-hidden="true" viewBox="0 0 16 16" className="mt-1 size-3.5 shrink-0 text-accent">
                        <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      {x}
                    </li>
                  ))}
                </ul>
                <Link href="/inscription" className="btn-primaire mt-8 py-2.5 text-base">
                  Essayer {o.nom} {ESSAI_JOURS} jours gratuitement
                </Link>
              </section>
            ))}
          </div>
          <p className="mt-4 text-sm text-discret">
            Prix en euros hors taxes, TVA en sus au taux en vigueur. Service réservé aux professionnels. Conditions détaillées dans les{" "}
            <Link href="/legal/cgv" className="text-accent underline-offset-2 hover:underline">conditions générales de vente</Link>.
          </p>
        </section>

        <section aria-labelledby="titre-comparatif" className="border-y border-bord bg-surface">
          <div className="mx-auto max-w-6xl px-4 py-14">
            <h2 id="titre-comparatif" className="text-2xl font-semibold tracking-tight">Comparer les offres</h2>
            <div className="mt-6 overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Fonctions incluses dans chaque offre</caption>
                <thead>
                  <tr className="border-b border-bord text-left">
                    <th scope="col" className="py-3 pr-4 font-medium text-discret">Fonction</th>
                    {OFFRES.map((o) => (
                      <th key={o.code} scope="col" className="w-20 py-3 text-center font-semibold sm:w-32">{o.nom}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {COMPARATIF.map((l) => (
                    <tr key={l.libelle} className="border-b border-bord">
                      <th scope="row" className="py-3 pr-4 text-left font-normal">{l.libelle}</th>
                      {OFFRES.map((o) => (
                        <td key={o.code} className="py-3 text-center text-[0.8rem] sm:text-sm"><Marque v={l.valeurs[o.code]} /></td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-4 max-w-3xl text-sm text-discret">
              Pour garantir la qualité du service, certains envois sont plafonnés par entreprise et par jour (emails, lectures de justificatifs, imports
              bancaires) à un niveau qui couvre largement l'usage d'une petite entreprise.
            </p>
          </div>
        </section>

        <section aria-labelledby="titre-questions-tarifs" className="mx-auto max-w-3xl px-4 py-16">
          <h2 id="titre-questions-tarifs" className="text-2xl font-semibold tracking-tight">Questions sur l'abonnement</h2>
          <dl className="mt-6 space-y-6">
            {QUESTIONS.map(([q, r]) => (
              <div key={q}>
                <dt className="font-medium">{q}</dt>
                <dd className="mt-1.5 leading-relaxed text-discret">{r}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-12 flex flex-wrap items-center gap-4">
            <Link href="/inscription" className="btn-primaire px-5 py-3 text-base">Créer mon compte</Link>
            <Link href="/#fonctionnalites" className="text-accent underline-offset-2 hover:underline">Voir les fonctionnalités</Link>
          </div>
        </section>
      </main>
      <PiedPublic />
    </div>
  );
}
