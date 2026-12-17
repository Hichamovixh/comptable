import Link from "next/link";
import { FormulaireAction } from "@/components/FormulaireAction";
import { contexte } from "@/lib/auth";
import { comptesActifs, formaterIban, nomCompte } from "@/lib/banque/comptes";
import { listerComptesBancaires } from "@/lib/banque/requetes";
import { aujourdhui, dateFr, eur } from "@/lib/format";
import type { CompteBancaire } from "@/lib/types";
import {
  archiverCompteBancaire,
  creerCompteBancaire,
  definirCompteParDefaut,
  enregistrerVirementInterne,
  modifierCompteBancaire,
  reactiverCompteBancaire,
  supprimerCompteBancaire,
  supprimerVirementInterne,
} from "./actions";

type Virement = { id: string; date_virement: string; montant: number; libelle: string; compte_source_id: string; compte_destination_id: string };

function ChampsCompte({ prefixe, compte }: { prefixe: string; compte?: CompteBancaire }) {
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <div>
        <label className="etiquette" htmlFor={`${prefixe}-libelle`}>Libellé du compte</label>
        <input id={`${prefixe}-libelle`} name="libelle" defaultValue={compte?.libelle} maxLength={80} placeholder="ex. Compte courant Qonto" className="champ" required />
      </div>
      <div>
        <label className="etiquette" htmlFor={`${prefixe}-banque`}>Banque</label>
        <input id={`${prefixe}-banque`} name="banque" defaultValue={compte?.banque} maxLength={80} className="champ" />
      </div>
      <div>
        <label className="etiquette" htmlFor={`${prefixe}-iban`}>IBAN</label>
        <input id={`${prefixe}-iban`} name="iban" defaultValue={compte?.iban ? formaterIban(compte.iban) : ""} className="champ" autoComplete="off" />
      </div>
      <div>
        <label className="etiquette" htmlFor={`${prefixe}-bic`}>BIC</label>
        <input id={`${prefixe}-bic`} name="bic" defaultValue={compte?.bic} className="champ" autoComplete="off" />
      </div>
    </div>
  );
}

export default async function PageComptesBancaires() {
  const { supabase, entreprise, peutEcrire, estAdmin } = await contexte();
  const [comptes, { data: s }, { data: v }] = await Promise.all([
    listerComptesBancaires(supabase, entreprise.id),
    supabase.rpc("soldes", { p_entreprise: entreprise.id, p_debut: "1900-01-01", p_fin: "2999-12-31" }),
    supabase
      .from("virements_internes")
      .select("id, date_virement, montant, libelle, compte_source_id, compte_destination_id")
      .eq("entreprise_id", entreprise.id)
      .order("date_virement", { ascending: false })
      .limit(50),
  ]);
  const soldes = new Map(((s ?? []) as { compte_num: string; debit: number; credit: number }[]).map((x) => [x.compte_num, Number(x.debit) - Number(x.credit)]));
  const actifs = comptesActifs(comptes);
  const parId = new Map(comptes.map((c) => [c.id, c]));
  const virements = (v ?? []) as Virement[];
  const total = actifs.reduce((t, c) => t + (soldes.get(c.compte_num) ?? 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="titre mr-auto">Comptes bancaires</h1>
        <Link href="/banque" className="btn">← Banque</Link>
      </div>
      <p className="text-sm text-discret">
        Chaque compte a son propre compte comptable (512000 pour le compte principal, puis 512101, 512102…). Le compte par défaut reçoit les
        encaissements et paiements saisis sans autre précision, et son IBAN figure sur vos factures (choix possible facture par facture).
      </p>

      <section className="carte overflow-x-auto">
        <table className="tableau">
          <thead><tr><th>Compte</th><th>Banque</th><th>IBAN</th><th className="num">Solde comptable</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {comptes.map((c) => (
              <tr key={c.id} className={c.archive ? "text-discret" : undefined}>
                <td>
                  {nomCompte(c)}
                  {c.par_defaut && <span className="ml-2 pastille border-accent text-accent">par défaut</span>}
                  {c.archive && <span className="ml-2 pastille">archivé</span>}
                </td>
                <td>{c.banque || "—"}</td>
                <td className="whitespace-nowrap tabular-nums">{c.iban ? formaterIban(c.iban) : "—"}{c.bic && <span className="text-xs text-discret"> · {c.bic}</span>}</td>
                <td className="num">{eur(soldes.get(c.compte_num) ?? 0)}</td>
                <td className="text-right">
                  {estAdmin && peutEcrire && (
                    <div className="flex flex-wrap justify-end gap-1">
                      {!c.archive && !c.par_defaut && (
                        <FormulaireAction action={definirCompteParDefaut.bind(null, c.id)} libelle="Par défaut" variante="normal" descriptionBouton={`Faire de ${c.libelle} le compte par défaut`}>{null}</FormulaireAction>
                      )}
                      {!c.archive && !c.par_defaut && (
                        <FormulaireAction action={archiverCompteBancaire.bind(null, c.id)} libelle="Archiver" variante="normal" confirmation={`Archiver « ${c.libelle} » ? Ses écritures restent, il ne recevra plus de nouveau mouvement.`} descriptionBouton={`Archiver ${c.libelle}`}>{null}</FormulaireAction>
                      )}
                      {c.archive && (
                        <FormulaireAction action={reactiverCompteBancaire.bind(null, c.id)} libelle="Réactiver" variante="normal" descriptionBouton={`Réactiver ${c.libelle}`}>{null}</FormulaireAction>
                      )}
                      {!c.par_defaut && (
                        <FormulaireAction action={supprimerCompteBancaire.bind(null, c.id)} libelle="Supprimer" variante="danger" confirmation={`Supprimer « ${c.libelle} » ? Possible seulement s'il n'a jamais été utilisé (sinon, archivez-le).`} descriptionBouton={`Supprimer ${c.libelle}`}>{null}</FormulaireAction>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            ))}
            <tr className="font-semibold"><td colSpan={3}>Total des comptes actifs</td><td className="num">{eur(total)}</td><td /></tr>
          </tbody>
        </table>
      </section>

      {estAdmin && peutEcrire && (
        <>
          <FormulaireAction action={creerCompteBancaire} libelle="Créer le compte" className="carte">
            <h2 className="mb-2 font-medium">Ajouter un compte bancaire</h2>
            <ChampsCompte prefixe="nouveau" />
            <label className="mt-3 flex items-center gap-2 text-sm">
              <input type="checkbox" name="par_defaut" /> En faire le compte par défaut (IBAN des prochaines factures)
            </label>
          </FormulaireAction>
          {comptes.map((c) => (
            <details key={c.id} className="carte">
              <summary className="cursor-pointer font-medium">Modifier « {c.libelle} »</summary>
              <FormulaireAction action={modifierCompteBancaire.bind(null, c.id)} libelle="Enregistrer le compte" className="mt-3">
                <ChampsCompte prefixe={c.id} compte={c} />
              </FormulaireAction>
            </details>
          ))}
        </>
      )}

      <section className="carte space-y-3">
        <h2 className="font-medium">Virements internes</h2>
        <p className="text-sm text-discret">
          Argent déplacé d&apos;un de vos comptes à un autre : deux écritures de banque via le compte 580000 « Virements internes », soldé dès
          l&apos;enregistrement. Depuis Banque, le débit et le crédit des deux relevés se rapprochent de ce même virement.
        </p>
        {peutEcrire && actifs.length >= 2 && (
          <FormulaireAction action={enregistrerVirementInterne} libelle="Enregistrer le virement">
            <div className="grid gap-3 sm:grid-cols-5">
              <div>
                <label className="etiquette" htmlFor="compte_source_id">Compte débité</label>
                <select id="compte_source_id" name="compte_source_id" className="champ" defaultValue={actifs[0].id}>
                  {actifs.map((c) => <option key={c.id} value={c.id}>{nomCompte(c)}</option>)}
                </select>
              </div>
              <div>
                <label className="etiquette" htmlFor="compte_destination_id">Compte crédité</label>
                <select id="compte_destination_id" name="compte_destination_id" className="champ" defaultValue={actifs[1].id}>
                  {actifs.map((c) => <option key={c.id} value={c.id}>{nomCompte(c)}</option>)}
                </select>
              </div>
              <div>
                <label className="etiquette" htmlFor="date_virement">Date</label>
                <input id="date_virement" name="date_virement" type="date" defaultValue={aujourdhui()} className="champ" required />
              </div>
              <div>
                <label className="etiquette" htmlFor="montant_virement">Montant</label>
                <input id="montant_virement" name="montant" inputMode="decimal" className="champ" required />
              </div>
              <div>
                <label className="etiquette" htmlFor="libelle_virement">Libellé</label>
                <input id="libelle_virement" name="libelle" maxLength={200} className="champ" />
              </div>
            </div>
          </FormulaireAction>
        )}
        {actifs.length < 2 && <p className="text-sm text-discret">Ajoutez un deuxième compte pour enregistrer des virements internes.</p>}
        {virements.length > 0 && (
          <table className="tableau">
            <thead><tr><th>Date</th><th>De</th><th>Vers</th><th>Libellé</th><th className="num">Montant</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {virements.map((x) => (
                <tr key={x.id}>
                  <td>{dateFr(x.date_virement)}</td>
                  <td>{parId.get(x.compte_source_id)?.libelle ?? "—"}</td>
                  <td>{parId.get(x.compte_destination_id)?.libelle ?? "—"}</td>
                  <td>{x.libelle}</td>
                  <td className="num">{eur(x.montant)}</td>
                  <td className="text-right">
                    {peutEcrire && (
                      <FormulaireAction action={supprimerVirementInterne.bind(null, x.id)} libelle="×" variante="normal" confirmation="Supprimer ce virement interne et ses deux écritures ? Les opérations bancaires rapprochées redeviendront à traiter." descriptionBouton={`Supprimer le virement du ${dateFr(x.date_virement)}`}>{null}</FormulaireAction>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
