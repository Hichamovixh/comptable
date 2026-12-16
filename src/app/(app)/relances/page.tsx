import Link from "next/link";
import { BoutonRelancer } from "@/components/BoutonRelancer";
import { FormulaireAction } from "@/components/FormulaireAction";
import { ZoneAnnonces } from "@/components/ZoneAnnonces";
import { contexte } from "@/lib/auth";
import { emailConfigure } from "@/lib/email";
import { aujourdhui, dateFr, eur, jourParis } from "@/lib/format";
import { PALIERS, type NiveauRelance } from "@/lib/relances";
import { basculerRelancesAuto } from "./actions";

type ARelancer = { facture_id: string; numero: string; client: string; email: string; reste: number; date_echeance: string; jours_retard: number; niveau: NiveauRelance; derniere_relance: string | null };
type Historique = { id: string; niveau: number; canal: string; destinataire: string; envoyee_le: string; factures: { numero: string; id: string } | null };

const CANAL: Record<string, string> = { auto: "Automatique", email: "Email", messagerie: "Messagerie", manuel: "Téléphone / courrier" };

export default async function PageRelances() {
  const { supabase, entreprise, peutEcrire, estAdmin } = await contexte();
  const [{ data: a, error }, { data: h }] = await Promise.all([
    supabase.rpc("relances_a_faire", { p_entreprise: entreprise.id, p_date: aujourdhui() }),
    supabase.from("relances").select("id, niveau, canal, destinataire, envoyee_le, factures(numero, id)").eq("entreprise_id", entreprise.id).order("envoyee_le", { ascending: false }).limit(30),
  ]);
  if (error) throw new Error(error.message);
  const aRelancer = (a ?? []) as ARelancer[];
  const historique = (h ?? []) as unknown as Historique[];
  const auto = entreprise.relances_auto ?? false;
  const direct = emailConfigure();

  return (
    <div className="space-y-4">
      <ZoneAnnonces>
      <div>
        <h1 className="titre">Relances</h1>
        <p className="text-sm text-discret">
          3 paliers : {([1, 2, 3] as NiveauRelance[]).map((n) => `${PALIERS[n].nom.toLowerCase()} à J+${PALIERS[n].jours}`).join(", ")} après l'échéance.
        </p>
      </div>

      {estAdmin && (
        <div className="carte flex flex-wrap items-center gap-3 text-sm">
          <span className="mr-auto">
            Relances automatiques : <strong>{auto ? "activées" : "désactivées"}</strong>
            {!direct && <span className="block text-xs text-discret">Nécessite l'envoi direct d'emails (service à configurer). En attendant, relancez en un clic ci-dessous.</span>}
            {direct && auto && <span className="block text-xs text-discret">Chaque matin, les relances dues partent par email à vos clients (copie de réponse vers votre adresse).</span>}
          </span>
          <FormulaireAction action={basculerRelancesAuto.bind(null, !auto)} libelle={auto ? "Désactiver" : "Activer"} variante={auto ? "normal" : "primaire"} descriptionBouton={auto ? "Désactiver les relances automatiques" : "Activer les relances automatiques"}>{null}</FormulaireAction>
        </div>
      )}

      <section className="space-y-2">
        <h2 className="font-medium">À relancer ({aRelancer.length})</h2>
        {aRelancer.length === 0 && (
          <p className="carte text-sm text-discret">
            Aucune relance à faire pour le moment. Une facture impayée apparaît ici automatiquement {PALIERS[1].jours} jours après son échéance, avec un message prêt à envoyer.
          </p>
        )}
        {aRelancer.map((r) => (
          <div key={r.facture_id} className="carte flex flex-wrap items-center gap-3 text-sm">
            <div className="mr-auto">
              <Link href={`/factures/${r.facture_id}`} className="font-medium text-accent hover:underline">{r.numero}</Link> — {r.client}
              <div className="text-xs text-discret">
                {eur(r.reste)} dû · échue le {dateFr(r.date_echeance)} ({r.jours_retard} j) {r.derniere_relance && `· dernière relance le ${dateFr(r.derniere_relance)}`}
              </div>
            </div>
            <span className={`pastille ${r.niveau === 3 ? "border-danger text-danger" : ""}`}>{PALIERS[r.niveau].nom}</span>
            {peutEcrire && <BoutonRelancer factureId={r.facture_id} niveau={r.niveau} libelle="Relancer" description={`Relancer ${r.client} pour la facture ${r.numero}`} />}
          </div>
        ))}
      </section>

      {historique.length > 0 && (
        <section className="carte overflow-x-auto">
          <h2 className="mb-2 font-medium">Historique</h2>
          <table className="tableau">
            <thead><tr><th>Date</th><th>Facture</th><th>Palier</th><th>Canal</th><th>Destinataire</th></tr></thead>
            <tbody>
              {historique.map((x) => (
                <tr key={x.id}>
                  <td>{dateFr(jourParis(x.envoyee_le))}</td>
                  <td>{x.factures && <Link href={`/factures/${x.factures.id}`} className="text-accent hover:underline">{x.factures.numero}</Link>}</td>
                  <td>{PALIERS[x.niveau as NiveauRelance]?.nom}</td>
                  <td>{CANAL[x.canal] ?? x.canal}</td>
                  <td className="text-discret">{x.destinataire}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      </ZoneAnnonces>
    </div>
  );
}
