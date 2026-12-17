"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { analyserJustificatif } from "@/app/(app)/depenses/actions";
import { aujourdhui, eur } from "@/lib/format";
import { nomCompte } from "@/lib/banque/comptes";
import type { Compte, CompteBancaire, EtatAction } from "@/lib/types";

type Props = {
  action: (e: EtatAction, fd: FormData) => Promise<EtatAction>;
  comptes: Compte[];
  franchise: boolean;
  lectureAuto: boolean;
  /** Comptes bancaires actifs (compte par défaut en tête) : choix du compte de paiement s'il y en a plusieurs */
  comptesBancaires?: CompteBancaire[];
};

const VIDE = { date: "", fournisseur: "", libelle: "", compte: "606400", montant: "", saisie: "ttc", taux: "20", htExact: "", tvaExact: "" };

export function FormDepense({ action, comptes, franchise, lectureAuto, comptesBancaires = [] }: Props) {
  const ref = useRef<HTMLFormElement>(null);
  const [v, setV] = useState({ ...VIDE, date: aujourdhui(), taux: franchise ? "0" : "20" });
  const [payee, setPayee] = useState(true);
  const [lecture, setLecture] = useState<{ etat: "attente" | "ok" | "erreur"; message: string } | null>(null);
  const [enLecture, demarrer] = useTransition();
  const [etat, envoyer, enCours] = useActionState(async (e: EtatAction, fd: FormData) => {
    const r = await action(e, fd);
    if (r.ok) {
      ref.current?.reset();
      setV({ ...VIDE, date: aujourdhui(), taux: franchise ? "0" : "20" });
      setLecture(null);
    }
    return r;
  }, {});

  const maj = (k: keyof typeof VIDE) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setV((x) => ({ ...x, [k]: e.target.value, ...(k === "montant" || k === "saisie" || k === "taux" ? { htExact: "", tvaExact: "" } : {}) }));

  function lire(fichier: File | undefined) {
    if (!lectureAuto || !fichier) return;
    setLecture({ etat: "attente", message: "Lecture du justificatif…" });
    const fd = new FormData();
    fd.set("justificatif", fichier);
    demarrer(async () => {
      const r = await analyserJustificatif(fd);
      if (!r.ok) {
        setLecture({ etat: "erreur", message: r.erreur });
        return;
      }
      const l = r.lecture;
      const multiTaux = l.montant_ht > 0 && Math.abs((l.montant_ht * Number(l.taux_tva_principal)) / 100 - l.montant_tva) > 0.05;
      setV((x) => ({
        ...x,
        date: l.date || x.date,
        fournisseur: l.fournisseur || x.fournisseur,
        libelle: [l.libelle, l.numero && `n° ${l.numero}`].filter(Boolean).join(" — ") || x.libelle,
        compte: l.compte || x.compte,
        montant: l.montant_ttc ? l.montant_ttc.toFixed(2) : x.montant,
        saisie: "ttc",
        taux: franchise ? "0" : l.taux_tva_principal,
        htExact: multiTaux ? l.montant_ht.toFixed(2) : "",
        tvaExact: multiTaux ? l.montant_tva.toFixed(2) : "",
      }));
      setLecture({
        etat: "ok",
        message:
          `Lu : ${l.fournisseur} — ${eur(l.montant_ttc)} TTC dont TVA ${eur(l.montant_tva)}${multiTaux ? " (plusieurs taux : montants exacts conservés)" : ""}. Vérifiez avant d'enregistrer.` +
          (l.remarque ? ` ⚠ ${l.remarque}` : ""),
      });
    });
  }

  return (
    <form ref={ref} action={envoyer} className="carte space-y-3">
      <div className={`rounded-md border border-dashed p-3 ${lectureAuto ? "border-accent" : "border-bord"}`}>
        <label className="etiquette" htmlFor="justificatif">
          {lectureAuto ? "Justificatif — déposez la photo ou le PDF : les champs se remplissent tout seuls" : "Justificatif (PDF, photo — 10 Mo)"}
        </label>
        <input
          id="justificatif"
          name="justificatif"
          type="file"
          accept="application/pdf,image/*"
          capture="environment"
          className="champ"
          onChange={(e) => lire(e.target.files?.[0])}
        />
        {lecture && (
          <p className={`mt-2 text-sm ${lecture.etat === "erreur" ? "text-danger" : lecture.etat === "ok" ? "text-succes" : "text-discret"}`} role="status">
            {enLecture ? "Lecture du justificatif…" : lecture.message}
          </p>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        <div>
          <label className="etiquette" htmlFor="date_depense">Date de la facture</label>
          <input id="date_depense" name="date_depense" type="date" value={v.date} onChange={maj("date")} className="champ" required />
        </div>
        <div>
          <label className="etiquette" htmlFor="fournisseur">Fournisseur</label>
          <input id="fournisseur" name="fournisseur" value={v.fournisseur} onChange={maj("fournisseur")} className="champ" required />
        </div>
        <div className="sm:col-span-2">
          <label className="etiquette" htmlFor="libelle">Libellé</label>
          <input id="libelle" name="libelle" value={v.libelle} onChange={maj("libelle")} className="champ" />
        </div>
        <div className="sm:col-span-2">
          <label className="etiquette" htmlFor="compte">Catégorie</label>
          <select id="compte" name="compte" value={v.compte} onChange={maj("compte")} className="champ">
            {comptes.map((c) => <option key={c.numero} value={c.numero}>{c.libelle} ({c.numero})</option>)}
          </select>
        </div>
        <div>
          <label className="etiquette" htmlFor="montant">Montant</label>
          <div className="flex gap-1">
            <input id="montant" name="montant" inputMode="decimal" value={v.montant} onChange={maj("montant")} className="champ" required />
            <select name="saisie" value={v.saisie} onChange={maj("saisie")} className="champ w-20" aria-label="HT ou TTC">
              <option value="ttc">TTC</option>
              <option value="ht">HT</option>
            </select>
          </div>
        </div>
        <div>
          <label className="etiquette" htmlFor="taux_tva">TVA</label>
          <select id="taux_tva" name="taux_tva" value={v.taux} onChange={maj("taux")} className="champ">
            {[20, 10, 5.5, 2.1, 0].map((t) => <option key={t} value={t}>{t} %</option>)}
          </select>
        </div>
        <input type="hidden" name="ht_exact" value={v.htExact} />
        <input type="hidden" name="tva_exact" value={v.tvaExact} />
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
        {payee && comptesBancaires.length > 1 && (
          <div>
            <label className="etiquette" htmlFor="compte_bancaire_id">Payée depuis</label>
            <select id="compte_bancaire_id" name="compte_bancaire_id" defaultValue={comptesBancaires[0].id} className="champ">
              {comptesBancaires.map((c) => <option key={c.id} value={c.id}>{nomCompte(c)}</option>)}
            </select>
          </div>
        )}
      </div>
      {v.compte.startsWith("2") && (
        <p className="text-xs text-discret">Immobilisation : elle sera amortie sur plusieurs années (durée modifiable dans Immobilisations). Réservé aux achats durables de 500 € HT ou plus.</p>
      )}
      {v.htExact && <p className="text-xs text-discret">Montants exacts du justificatif : HT {eur(Number(v.htExact))}, TVA {eur(Number(v.tvaExact))}.</p>}
      {franchise && <p className="text-xs text-discret">Franchise en base : la TVA payée n'est pas récupérable, elle est comptée dans la charge.</p>}
      <div className="flex items-center gap-3">
        <button type="submit" className="btn-primaire" disabled={enCours || enLecture}>{enCours ? "…" : "Ajouter la dépense"}</button>
        {etat.erreur && <p className="text-sm text-danger" role="alert">{etat.erreur}</p>}
        {etat.ok && !etat.erreur && <p className="text-sm text-succes">{etat.ok}</p>}
      </div>
    </form>
  );
}
