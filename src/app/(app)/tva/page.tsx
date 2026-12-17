import Link from "next/link";
import { contexte } from "@/lib/auth";
import { eur } from "@/lib/format";
import { exerciceCourant, mois, trimestre, type Periode } from "@/lib/periodes";

type Ligne = { sens: "collectee" | "deductible"; taux: number | null; base_ht: number; tva: number };

const REPERE_CA3: Record<string, string> = { "20": "ligne 08", "10": "ligne 9B", "5.5": "ligne 09" };

export default async function PageTva(props: PageProps<"/tva">) {
  const sp = await props.searchParams;
  const { supabase, entreprise } = await contexte();
  const aujourd = new Date();
  const annee = /^\d{4}$/.test(String(sp.annee ?? "")) ? Number(sp.annee) : aujourd.getUTCFullYear();
  const vue = sp.vue === "mois" || sp.vue === "trimestre" || sp.vue === "annee" ? sp.vue : entreprise.regime_tva === "reel_normal" ? "mois" : "annee";

  const periodes: Periode[] =
    vue === "mois" ? Array.from({ length: 12 }, (_, i) => mois(annee, i + 1))
    : vue === "trimestre" ? [1, 2, 3, 4].map((t) => trimestre(annee, t))
    : [{ debut: `${annee}-01-01`, fin: `${annee}-12-31`, libelle: `Année ${annee}` }];

  if (entreprise.regime_tva === "franchise") {
    const ex = exerciceCourant(entreprise);
    const { data } = await supabase.rpc("soldes", { p_entreprise: entreprise.id, p_debut: `${annee}-01-01`, p_fin: `${annee}-12-31` });
    const ca = ((data ?? []) as { compte_num: string; debit: number; credit: number }[])
      .filter((x) => x.compte_num.startsWith("70"))
      .reduce((s, x) => s + Number(x.credit) - Number(x.debit), 0);
    return (
      <div className="space-y-4">
        <h1 className="titre">TVA — franchise en base</h1>
        <div className="carte space-y-2 text-sm">
          <p>Vous ne facturez pas la TVA (mention art. 293 B du CGI ajoutée automatiquement).</p>
          <p>Chiffre d'affaires {annee} : <strong>{eur(ca)}</strong> ({ex.libelle}).</p>
          <p className="text-discret">
            Surveillez les seuils de franchise (prestations de services : 37 500 € en 2025-2026, vérifiez le seuil en vigueur) :
            au-delà, la TVA est due et il faut basculer en réel dans Paramètres.
          </p>
        </div>
      </div>
    );
  }

  const resultats = await Promise.all(
    periodes.map(async (p) => {
      const { data, error } = await supabase.rpc("synthese_tva", { p_entreprise: entreprise.id, p_debut: p.debut, p_fin: p.fin });
      if (error) throw new Error(error.message);
      const lignes = (data ?? []) as Ligne[];
      const collectee = lignes.filter((l) => l.sens === "collectee");
      const deductible = lignes.filter((l) => l.sens === "deductible").reduce((s, l) => s + Number(l.tva), 0);
      const totalCollectee = collectee.reduce((s, l) => s + Number(l.tva), 0);
      return { p, collectee, deductible, totalCollectee, net: totalCollectee - deductible };
    }),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="titre mr-auto">TVA {annee}</h1>
        {(["mois", "trimestre", "annee"] as const).map((v) => (
          <Link key={v} href={`/tva?annee=${annee}&vue=${v}`} className={v === vue ? "btn border-accent" : "btn"} aria-current={v === vue ? "page" : undefined}>
            {v === "mois" ? "Mensuel (CA3)" : v === "trimestre" ? "Trimestriel" : "Annuel (CA12)"}
          </Link>
        ))}
        <Link className="btn" href={`/tva?annee=${annee - 1}&vue=${vue}`} aria-label={`Année ${annee - 1}`} title={`Année ${annee - 1}`}>←</Link>
        <Link className="btn" href={`/tva?annee=${annee + 1}&vue=${vue}`} aria-label={`Année ${annee + 1}`} title={`Année ${annee + 1}`}>→</Link>
      </div>
      <p className="text-sm text-discret">
        {entreprise.tva_sur_debits ? "Option sur les débits : TVA exigible à la facturation." : "TVA exigible à l'encaissement (prestations de services)."}
        {" "}TVA déductible retenue à la date de paiement des dépenses. Montants à reporter sur votre déclaration (espace professionnel impots.gouv.fr).{" "}
        <Link href="/aide#tva" className="text-accent hover:underline">Comment lire ce tableau ?</Link>{" "}
        <Link href="/declarations/tva" className="text-accent hover:underline">Préparer la déclaration case par case</Link>
      </p>
      <div className="carte overflow-x-auto">
        <table className="tableau">
          <thead>
            <tr><th>Période</th><th>Bases HT par taux</th><th className="num">TVA collectée</th><th className="num">TVA déductible</th><th className="num">À payer / crédit</th></tr>
          </thead>
          <tbody>
            {resultats.map((r) => (
              <tr key={r.p.debut}>
                <td>{r.p.libelle}</td>
                <td className="text-xs">
                  {r.collectee.length === 0 ? "—" : r.collectee.map((c) => (
                    <div key={String(c.taux)}>
                      {c.taux} % : base {eur(c.base_ht)} → {eur(c.tva)}
                      {REPERE_CA3[String(Number(c.taux))] && <span className="text-discret"> ({REPERE_CA3[String(Number(c.taux))]})</span>}
                    </div>
                  ))}
                </td>
                <td className="num">{eur(r.totalCollectee)}</td>
                <td className="num">{eur(r.deductible)} <span className="text-xs text-discret">(l. 20)</span></td>
                <td className={`num font-semibold ${r.net < 0 ? "text-succes" : ""}`}>
                  {r.net >= 0 ? eur(r.net) : `Crédit ${eur(-r.net)}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
