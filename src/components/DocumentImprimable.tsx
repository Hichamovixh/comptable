import { BoutonImprimer } from "@/components/BoutonImprimer";
import { contenuEpc } from "@/lib/epc";
import { dateFr, eur } from "@/lib/format";
import { couleurOu, type Habillage } from "@/lib/identite";
import { svgQr } from "@/lib/qr";
import type { Client, Entreprise, Ligne, Ventilation } from "@/lib/types";

type Props = {
  titre: string;
  numero: string;
  emetteur: Entreprise;
  client: Client;
  date: string | null;
  infos: [string, string][];
  objet: string;
  lignes: Ligne[];
  ventilation: Ventilation[];
  total_ht: number;
  total_tva: number;
  total_ttc: number;
  mentions: string[];
  notes?: string;
  signature?: boolean;
  filigrane?: string;
  /** Référence de virement (n° de facture) : affiche le QR code de paiement si l'IBAN est valide. */
  referenceVirement?: string;
  /** Logo et couleur d'accent de l'entreprise (documents seulement, jamais l'interface de l'application). */
  habillage?: Habillage;
  /** Texte d'introduction (après l'objet) et de conclusion (après les totaux), propres au document. */
  intro?: string;
  conclusion?: string;
};

function nb(n: number): string {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 }).format(n);
}

export function DocumentImprimable(p: Props) {
  const e = p.emetteur;
  const franchise = e.regime_tva === "franchise";
  // Couleur validée (contraste ≥ 4,5:1 sur blanc), sinon noir : titres, filets et total
  const accent = couleurOu(p.habillage?.couleur, "#000000");
  const logo = p.habillage?.logoUrl ?? null;
  return (
    <div className="mx-auto max-w-[210mm] bg-white p-4 text-[13px] leading-snug text-black sm:p-8 print:p-0">
      <div className="no-print mb-6 flex justify-end gap-2">
        <BoutonImprimer />
      </div>
      {p.filigrane && (
        <p className="mb-4 rounded border border-orange-400 bg-orange-50 p-2 text-center text-sm font-semibold text-orange-700">{p.filigrane}</p>
      )}
      <header className="flex justify-between gap-8">
        <div>
          {logo && (
            // Logo servi par une route serveur authentifiée ou validée par jeton (pas d'optimisation d'image)
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt={`Logo ${e.raison_sociale}`} className="mb-2 block h-auto max-h-16 w-auto max-w-[200px] object-contain" data-logo-document="" />
          )}
          <p className="text-lg font-bold">{e.raison_sociale}</p>
          <p>{e.adresse}</p>
          <p>{e.code_postal} {e.ville}</p>
          {e.email && <p>{e.email}</p>}
          {e.telephone && <p>{e.telephone}</p>}
        </div>
        <div className="text-right">
          <p className="text-2xl font-bold uppercase tracking-wide" style={{ color: accent }}>{p.titre}</p>
          <p className="font-semibold">N° {p.numero}</p>
          <p>Date : {dateFr(p.date)}</p>
          {p.infos.map(([k, v]) => <p key={k}>{k} : {v}</p>)}
        </div>
      </header>

      <section className="mt-8 ml-auto w-full rounded border border-gray-300 p-3 sm:w-1/2">
        <p className="font-semibold">{p.client.nom}</p>
        <p>{p.client.adresse}</p>
        <p>{p.client.code_postal} {p.client.ville}</p>
        {p.client.pays && p.client.pays !== "France" && <p>{p.client.pays}</p>}
        {p.client.siren && <p>SIREN : {p.client.siren}</p>}
        {p.client.tva_intra && <p>TVA : {p.client.tva_intra}</p>}
      </section>

      {p.objet && <p className="mt-6"><strong>Objet :</strong> {p.objet}</p>}
      {p.intro?.trim() && <p className="mt-3 whitespace-pre-line">{p.intro.trim()}</p>}

      <div className="mt-4 overflow-x-auto print:overflow-visible">
      <table className="w-full min-w-[520px] border-collapse print:min-w-0">
        <thead>
          <tr className="border-b-2 text-left" style={{ borderBottomColor: accent }}>
            <th className="py-1">Désignation</th>
            <th className="py-1 text-right">Qté</th>
            <th className="py-1 text-right">PU HT</th>
            {!franchise && <th className="py-1 text-right">TVA</th>}
            <th className="py-1 text-right">Total HT</th>
          </tr>
        </thead>
        <tbody>
          {p.lignes.map((l, i) => (
            <tr key={i} className="border-b border-gray-200 align-top">
              <td className="whitespace-pre-line py-1 pr-2">{l.designation}</td>
              <td className="py-1 text-right whitespace-nowrap">{nb(l.quantite)} {l.unite}</td>
              <td className="py-1 text-right whitespace-nowrap">{eur(l.prix_unitaire_ht)}</td>
              {!franchise && <td className="py-1 text-right">{l.taux_tva} %</td>}
              <td className="py-1 text-right whitespace-nowrap">{eur(Math.round(l.quantite * l.prix_unitaire_ht * 100) / 100)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>

      <div className="mt-4 ml-auto w-full max-w-64">
        <div className="flex justify-between"><span>Total HT</span><span>{eur(p.total_ht)}</span></div>
        {!franchise && p.ventilation.filter((v) => v.taux > 0).map((v) => (
          <div key={v.taux} className="flex justify-between"><span>TVA {v.taux} % (base {eur(v.base_ht)})</span><span>{eur(v.tva)}</span></div>
        ))}
        <div className="mt-1 flex justify-between border-t-2 pt-1 text-base font-bold" style={{ borderTopColor: accent, color: accent }}>
          <span>{franchise ? "Total" : "Total TTC"}</span><span>{eur(p.total_ttc)}</span>
        </div>
      </div>

      {(() => {
        if (!p.referenceVirement) return null;
        const epc = contenuEpc({ beneficiaire: e.raison_sociale, iban: e.iban, bic: e.bic, montant: Number(p.total_ttc), reference: p.referenceVirement });
        if (!epc) return null;
        return (
          <div className="mt-6 flex items-center gap-3 break-inside-avoid">
            {/* SVG généré localement à partir de données validées (pas de contenu utilisateur brut) */}
            <div className="shrink-0" dangerouslySetInnerHTML={{ __html: svgQr(epc, 96) }} />
            <div className="text-xs">
              <p className="font-semibold">Payer par virement</p>
              <p className="text-gray-600">Scannez ce code avec votre application bancaire : bénéficiaire, IBAN, montant et référence sont pré-remplis.</p>
            </div>
          </div>
        );
      })()}

      {p.notes && <p className="mt-6 whitespace-pre-line">{p.notes}</p>}
      {p.conclusion?.trim() && <p className="mt-4 whitespace-pre-line">{p.conclusion.trim()}</p>}

      {p.signature && (
        <div className="mt-8 ml-auto w-72 rounded border border-gray-300 p-3 text-sm">
          <p>Bon pour accord, date et signature :</p>
          <div className="h-20" />
        </div>
      )}

      <footer className="mt-10 space-y-1 border-t border-gray-300 pt-3 text-[11px] text-gray-700">
        {p.mentions.map((m) => <p key={m}>{m}</p>)}
        {e.iban && <p>Règlement par virement — IBAN : {e.iban}{e.bic && ` — BIC : ${e.bic}`}</p>}
        <p>
          {e.raison_sociale}, {e.forme_juridique} au capital de {eur(e.capital)} — SIREN {e.siren}
          {e.rcs_ville && ` — RCS ${e.rcs_ville}`}
          {e.tva_intra && !franchise && ` — TVA ${e.tva_intra}`}
          {e.code_ape && ` — APE ${e.code_ape}`}
        </p>
        {e.mentions_libres && <p>{e.mentions_libres}</p>}
      </footer>
    </div>
  );
}
