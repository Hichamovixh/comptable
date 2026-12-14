import Link from "next/link";
import { EtatVide } from "@/components/EtatVide";
import { contexte } from "@/lib/auth";
import { COULEUR_ETAT, etatFacture, LIBELLE_ETAT, resteDu, type EtatFacture, type FactureAvecPaiements } from "@/lib/factures";
import { aujourdhui, dateFr, eur } from "@/lib/format";

const FILTRES: { cle: string; label: string; garde: (e: EtatFacture) => boolean }[] = [
  { cle: "toutes", label: "Toutes", garde: () => true },
  { cle: "impayees", label: "À encaisser", garde: (e) => e === "a_encaisser" || e === "partielle" || e === "en_retard" },
  { cle: "retard", label: "En retard", garde: (e) => e === "en_retard" },
  { cle: "brouillons", label: "Brouillons", garde: (e) => e === "brouillon" },
];

export default async function PageFactures(props: PageProps<"/factures">) {
  const sp = await props.searchParams;
  const filtre = FILTRES.find((f) => f.cle === sp.filtre) ?? FILTRES[0];
  const { supabase, entreprise, peutEcrire } = await contexte();
  const { data, error } = await supabase
    .from("factures")
    .select("*, paiements(montant), avoirs:factures!facture_origine_id(total_ttc, statut), clients(nom, email)")
    .eq("entreprise_id", entreprise.id)
    .order("statut", { ascending: true })
    .order("date_emission", { ascending: false, nullsFirst: true })
    .order("numero", { ascending: false });
  if (error) throw new Error(error.message);

  const jour = aujourdhui();
  const lignes = ((data ?? []) as FactureAvecPaiements[])
    .map((f) => ({ f, etat: etatFacture(f, jour), reste: resteDu(f) }))
    .filter((x) => filtre.garde(x.etat));
  const totalReste = lignes.filter((x) => x.f.type === "facture").reduce((s, x) => s + x.reste, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="titre mr-auto">Factures</h1>
        {peutEcrire && <Link href="/factures/nouvelle" className="btn-primaire">Nouvelle facture</Link>}
      </div>
      <div className="flex flex-wrap gap-1">
        {FILTRES.map((f) => (
          <Link key={f.cle} href={`/factures?filtre=${f.cle}`} className={f.cle === filtre.cle ? "btn border-accent" : "btn"} aria-current={f.cle === filtre.cle ? "page" : undefined}>
            {f.label}
          </Link>
        ))}
        <span className="ml-auto self-center text-sm text-discret">Reste à encaisser : <strong className="text-texte">{eur(totalReste)}</strong></span>
      </div>
      {lignes.length === 0 ? (
        filtre.cle === "toutes" ? (
          <EtatVide
            titre="Aucune facture pour l'instant"
            aide="factures"
            actions={peutEcrire ? [{ href: "/factures/nouvelle", libelle: "Créer ma première facture", primaire: true }, { href: "/devis", libelle: "Partir d'un devis" }] : []}
          >
            Créez un brouillon (modifiable à volonté), puis émettez-le : il reçoit alors son numéro définitif et son PDF Factur-X.
            Pensez à renseigner votre IBAN dans Entreprise pour afficher le QR code de virement.
          </EtatVide>
        ) : (
          <EtatVide titre={`Aucune facture dans « ${filtre.label} »`} actions={[{ href: "/factures", libelle: "Voir toutes les factures" }]}>
            {filtre.cle === "brouillons"
              ? "Tous vos documents sont émis."
              : filtre.cle === "retard"
                ? "Aucune facture en retard de paiement."
                : "Toutes vos factures émises sont encaissées."}
          </EtatVide>
        )
      ) : (
        <div className="carte overflow-x-auto">
          <table className="tableau">
            <thead>
              <tr><th>Numéro</th><th>Émise le</th><th>Échéance</th><th>Client</th><th>État</th><th className="num">TTC</th><th className="num">Reste dû</th></tr>
            </thead>
            <tbody>
              {lignes.map(({ f, etat, reste }) => (
                <tr key={f.id}>
                  <td>
                    <Link className="text-accent hover:underline" href={`/factures/${f.id}`}>
                      {f.numero ?? "Brouillon"}
                    </Link>
                    {f.type === "avoir" && <span className="ml-1 text-xs text-discret">(avoir)</span>}
                    {f.est_acompte && <span className="ml-1 text-xs text-discret">(acompte)</span>}
                  </td>
                  <td>{dateFr(f.date_emission)}</td>
                  <td>{dateFr(f.date_echeance)}</td>
                  <td>{f.clients?.nom}</td>
                  <td><span className={`pastille ${COULEUR_ETAT[etat]}`}>{LIBELLE_ETAT[etat]}</span></td>
                  <td className="num">{f.type === "avoir" ? "−" : ""}{eur(f.total_ttc)}</td>
                  <td className="num">{f.type === "facture" && f.statut === "emise" ? eur(reste) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
