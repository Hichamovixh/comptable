"use client";

import { useActionState, useRef, useState } from "react";
import { aujourdhui } from "@/lib/format";
import type { Compte, EtatAction } from "@/lib/types";

type Props = {
  action: (e: EtatAction, fd: FormData) => Promise<EtatAction>;
  comptes: Compte[];
  franchise: boolean;
};

export function FormDepense({ action, comptes, franchise }: Props) {
  const ref = useRef<HTMLFormElement>(null);
  const [payee, setPayee] = useState(true);
  const [etat, envoyer, enCours] = useActionState(async (e: EtatAction, fd: FormData) => {
    const r = await action(e, fd);
    if (r.ok) ref.current?.reset();
    return r;
  }, {});

  return (
    <form ref={ref} action={envoyer} className="carte space-y-3">
      <div className="grid gap-3 sm:grid-cols-4">
        <div>
          <label className="etiquette" htmlFor="date_depense">Date de la facture</label>
          <input id="date_depense" name="date_depense" type="date" defaultValue={aujourdhui()} className="champ" required />
        </div>
        <div>
          <label className="etiquette" htmlFor="fournisseur">Fournisseur</label>
          <input id="fournisseur" name="fournisseur" className="champ" required list="fournisseurs" />
        </div>
        <div className="sm:col-span-2">
          <label className="etiquette" htmlFor="libelle">Libellé</label>
          <input id="libelle" name="libelle" className="champ" />
        </div>
        <div className="sm:col-span-2">
          <label className="etiquette" htmlFor="compte">Catégorie</label>
          <select id="compte" name="compte" defaultValue="606400" className="champ">
            {comptes.map((c) => <option key={c.numero} value={c.numero}>{c.libelle} ({c.numero})</option>)}
          </select>
        </div>
        <div>
          <label className="etiquette" htmlFor="montant">Montant</label>
          <div className="flex gap-1">
            <input id="montant" name="montant" inputMode="decimal" className="champ" required />
            <select name="saisie" defaultValue="ttc" className="champ w-20" aria-label="HT ou TTC">
              <option value="ttc">TTC</option>
              <option value="ht">HT</option>
            </select>
          </div>
        </div>
        <div>
          <label className="etiquette" htmlFor="taux_tva">TVA</label>
          <select id="taux_tva" name="taux_tva" defaultValue={franchise ? "0" : "20"} className="champ">
            {[20, 10, 5.5, 2.1, 0].map((t) => <option key={t} value={t}>{t} %</option>)}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="etiquette" htmlFor="justificatif">Justificatif (PDF, photo — 10 Mo)</label>
          <input id="justificatif" name="justificatif" type="file" accept="application/pdf,image/*" capture="environment" className="champ" />
        </div>
        <label className="flex items-center gap-2 pt-5 text-sm">
          <input type="checkbox" name="payee" checked={payee} onChange={(e) => setPayee(e.target.checked)} />
          Déjà payée
        </label>
        {payee && (
          <div>
            <label className="etiquette" htmlFor="date_paiement">Payée le</label>
            <input id="date_paiement" name="date_paiement" type="date" defaultValue={aujourdhui()} className="champ" />
          </div>
        )}
      </div>
      {franchise && <p className="text-xs text-discret">Franchise en base : la TVA payée n'est pas récupérable, saisissez le TTC en charge.</p>}
      <div className="flex items-center gap-3">
        <button type="submit" className="btn-primaire" disabled={enCours}>{enCours ? "…" : "Ajouter la dépense"}</button>
        {etat.erreur && <p className="text-sm text-danger" role="alert">{etat.erreur}</p>}
        {etat.ok && !etat.erreur && <p className="text-sm text-succes">{etat.ok}</p>}
      </div>
    </form>
  );
}
