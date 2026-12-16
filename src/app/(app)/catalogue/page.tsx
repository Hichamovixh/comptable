import Link from "next/link";
import { EtatVide } from "@/components/EtatVide";
import { FormulaireAction } from "@/components/FormulaireAction";
import { contexte } from "@/lib/auth";
import { TAUX_TVA } from "@/lib/types";
import { ajouterArticle, modifierArticle, supprimerArticle } from "./actions";

type Article = { id: string; designation: string; unite: string; prix_unitaire_ht: number; taux_tva: number; utilisations: number };

function Champs({ a, franchise }: { a?: Article; franchise: boolean }) {
  return (
    <div className="grid flex-1 gap-2 sm:grid-cols-[3fr_1fr_1fr_1fr]">
      <input name="designation" defaultValue={a?.designation} className="champ" placeholder="Désignation" aria-label="Désignation" required />
      <input name="unite" defaultValue={a?.unite} className="champ" placeholder="Unité (j, h…)" aria-label="Unité" />
      <input name="prix_unitaire_ht" defaultValue={a ? String(a.prix_unitaire_ht) : ""} inputMode="decimal" className="champ" placeholder="Prix HT" aria-label="Prix unitaire HT" required />
      <select name="taux_tva" defaultValue={String(franchise ? 0 : a?.taux_tva ?? 20)} className="champ" aria-label="Taux de TVA" disabled={franchise}>
        {TAUX_TVA.map((t) => <option key={t} value={t}>{t} %</option>)}
      </select>
      {franchise && <input type="hidden" name="taux_tva" value="0" />}
    </div>
  );
}

export default async function PageCatalogue() {
  const { supabase, entreprise, peutEcrire } = await contexte();
  const { data } = await supabase
    .from("articles")
    .select("id, designation, unite, prix_unitaire_ht, taux_tva, utilisations")
    .eq("entreprise_id", entreprise.id)
    .order("designation");
  const articles = (data ?? []) as Article[];
  const franchise = entreprise.regime_tva === "franchise";

  return (
    <div className="space-y-4">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="titre mr-auto">Catalogue de prestations</h1>
          {peutEcrire && <Link href="/catalogue/import" className="btn">Importer un fichier CSV</Link>}
        </div>
        <p className="text-sm text-discret">
          Rempli automatiquement à chaque devis ou facture : tapez les premières lettres d'une ligne pour retrouver prix, unité et TVA.
        </p>
      </div>
      {peutEcrire && (
        <FormulaireAction action={ajouterArticle} libelle="Ajouter au catalogue" className="carte">
          <Champs franchise={franchise} />
        </FormulaireAction>
      )}
      <div className="space-y-2">
        {articles.map((a) =>
          peutEcrire ? (
            <div key={a.id} className="carte flex flex-wrap items-end gap-2">
              <FormulaireAction action={modifierArticle.bind(null, a.id)} libelle="Enregistrer" variante="normal" className="flex flex-1 flex-wrap items-end gap-2" descriptionBouton={`Enregistrer la prestation ${a.designation}`}>
                <Champs a={a} franchise={franchise} />
              </FormulaireAction>
              <span className="text-xs text-discret">{a.utilisations} utilisation(s)</span>
              <FormulaireAction action={supprimerArticle.bind(null, a.id)} libelle="Supprimer" variante="danger" confirmation={`Retirer « ${a.designation} » du catalogue ? Les devis et factures déjà créés ne changent pas.`} descriptionBouton={`Supprimer la prestation ${a.designation}`}>{null}</FormulaireAction>
            </div>
          ) : (
            <div key={a.id} className="carte text-sm">{a.designation} — {a.prix_unitaire_ht} € / {a.unite || "unité"}</div>
          ),
        )}
        {articles.length === 0 && (
          <EtatVide
            titre="Catalogue vide pour l'instant"
            actions={peutEcrire ? [{ href: "/devis/nouveau", libelle: "Créer un devis" }, { href: "/factures/nouvelle", libelle: "Créer une facture" }] : []}
          >
            Il se remplit tout seul avec les lignes de vos devis et factures. Vous pouvez aussi ajouter dès maintenant vos prestations
            habituelles avec le formulaire ci-dessus : elles seront proposées, avec leur prix, dès les premières lettres tapées.
          </EtatVide>
        )}
      </div>
    </div>
  );
}
