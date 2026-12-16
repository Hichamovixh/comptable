import Link from "next/link";
import { FormulaireAction } from "@/components/FormulaireAction";
import { abonnementValide } from "@/lib/abonnement";
import { contexte } from "@/lib/auth";
import { dateFr } from "@/lib/format";
import { OFFRES } from "@/lib/marque";
import { stripeConfigure } from "@/lib/stripe";
import { gererAbonnement, souscrire } from "./actions";

const LIBELLE: Record<string, string> = { essai: "Essai gratuit", actif: "Actif", impaye: "Paiement en échec", annule: "Résilié" };

export default async function PageAbonnement(props: PageProps<"/abonnement">) {
  const sp = await props.searchParams;
  const { entreprise: e, estAdmin } = await contexte();
  const valide = abonnementValide(e);
  const paiement = stripeConfigure();

  return (
    <div className="space-y-4">
      <h1 className="titre">Abonnement — {e.raison_sociale}</h1>
      {sp.retour === "ok" && (
        <p className="carte text-sm text-succes">Merci ! Le paiement est en cours de confirmation : l'abonnement s'active dans quelques secondes (rechargez la page).</p>
      )}
      <div className="carte text-sm">
        <p>
          Statut : <strong>{LIBELLE[e.abonnement_statut]}</strong>
          {e.abonnement_statut === "essai" && ` jusqu'au ${dateFr(e.essai_fin)}`}
          {e.abonnement_statut === "actif" && e.plan !== "essai" && ` — offre ${e.plan}`}
          {e.abonnement_fin && (e.abonnement_statut === "actif" || e.abonnement_statut === "annule") && ` — période en cours jusqu'au ${dateFr(e.abonnement_fin.slice(0, 10))}`}
          {e.abonnement_fin && e.abonnement_statut === "impaye" && ` — paiement en échec depuis le ${dateFr(e.abonnement_fin.slice(0, 10))} (14 jours de grâce)`}
        </p>
        {!valide && (
          <p className="mt-2 text-danger">
            Votre espace est en lecture seule : vos données, PDF et export FEC restent accessibles, mais la création et la modification sont suspendues.
          </p>
        )}
        {e.abonnement_statut === "impaye" && valide && (
          <p className="mt-2 text-danger">Dernier paiement refusé : mettez à jour votre moyen de paiement pour éviter le passage en lecture seule.</p>
        )}
      </div>

      <p className="text-sm">
        <Link href="/tarifs" className="text-accent underline-offset-2 hover:underline">Comparer les offres en détail (tarifs, fonctions incluses)</Link>
      </p>

      {!paiement ? (
        <p className="carte text-sm text-discret">Le paiement en ligne n'est pas encore configuré sur cette installation.</p>
      ) : !estAdmin ? (
        <p className="carte text-sm text-discret">Seuls les administrateurs de l'entreprise gèrent l'abonnement.</p>
      ) : e.abonnement_statut === "actif" || e.abonnement_statut === "impaye" ? (
        <FormulaireAction action={gererAbonnement} libelle="Gérer mon abonnement (factures, carte, résiliation)" className="carte">
          <p className="text-sm text-discret">Portail sécurisé Stripe : changement d'offre, moyen de paiement, factures, résiliation.</p>
        </FormulaireAction>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {OFFRES.map((o) => (
            <FormulaireAction key={o.code} action={souscrire.bind(null, o.code)} libelle={`Choisir ${o.nom}`} className="carte">
              <h2 className="text-lg font-semibold">{o.nom}</h2>
              <p className="text-sm text-discret">{o.pour}</p>
              <p className="my-2 text-2xl font-semibold">{o.prixMensuelHT} € <span className="text-sm font-normal text-discret">HT / mois</span></p>
              <ul className="space-y-1 text-sm">{o.inclus.map((x) => <li key={x}>✓ {x}</li>)}</ul>
            </FormulaireAction>
          ))}
        </div>
      )}
    </div>
  );
}
