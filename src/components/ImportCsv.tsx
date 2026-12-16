"use client";

import { useActionState, useMemo, useState, type ChangeEvent } from "react";
import { analyserBalance, CHAMPS_BALANCE, synthetiserBalance, verifierCorrespondanceBalance, type LigneBalance } from "@/lib/import/balance";
import { analyserArticles, CHAMPS_CATALOGUE } from "@/lib/import/catalogue";
import { analyserClients, CHAMPS_CLIENTS, type ClientExistant } from "@/lib/import/clients";
import {
  LIBELLES_ENCODAGE,
  LIBELLES_SEPARATEUR,
  LIGNES_MAX,
  lireFichierCsv,
  proposerCorrespondance,
  TAILLE_MAX_OCTETS,
  type ChampImport,
  type Correspondance,
  type FichierCsv,
  type LigneAnalysee,
} from "@/lib/import/csv";
import { eur } from "@/lib/format";
import type { EtatAction } from "@/lib/types";

type Props =
  | { type: "clients"; action: (e: EtatAction, fd: FormData) => Promise<EtatAction>; existants: ClientExistant[] }
  | { type: "catalogue"; action: (e: EtatAction, fd: FormData) => Promise<EtatAction>; existants: string[]; franchise: boolean }
  | {
      type: "balance";
      action: (e: EtatAction, fd: FormData) => Promise<EtatAction>;
      comptesConnus: string[];
      dateParDefaut: string;
      repriseExistante: boolean;
    };

const CHAMPS: Record<Props["type"], ChampImport[]> = { clients: CHAMPS_CLIENTS, catalogue: CHAMPS_CATALOGUE, balance: CHAMPS_BALANCE };
const MAX_APERCU = 200;

type Ligne = LigneAnalysee<Record<string, unknown> | null>;

function statut(l: Ligne, mettreAJour: boolean): { texte: string; classe: string } {
  if (l.erreurs.length > 0) return { texte: l.erreurs.join(" · "), classe: "text-danger" };
  if (l.doublonFichier !== undefined) return { texte: `Doublon de la ligne ${l.doublonFichier} : ignorée`, classe: "text-discret" };
  if (l.doublonExistant !== undefined) {
    return { texte: `Existe déjà (« ${l.doublonExistant} ») : ${mettreAJour ? "mise à jour" : "ignorée"}`, classe: "text-discret" };
  }
  if (l.valeurs === null) return { texte: l.avertissements.join(" · ") || "Ignorée", classe: "text-discret" };
  return { texte: l.avertissements.length ? `OK · ${l.avertissements.join(" · ")}` : "OK", classe: l.avertissements.length ? "" : "text-succes" };
}

function afficher(v: unknown): string {
  if (typeof v === "boolean") return v ? "Professionnel" : "Particulier";
  if (typeof v === "number") return v.toLocaleString("fr-FR");
  return v === null || v === undefined ? "" : String(v);
}

export function ImportCsv(props: Props) {
  const [etat, envoyer, enCours] = useActionState(props.action, {});
  const [fichier, setFichier] = useState<FichierCsv | null>(null);
  const [erreurLecture, setErreurLecture] = useState("");
  const [correspondance, setCorrespondance] = useState<Correspondance>({});
  const [mettreAJour, setMettreAJour] = useState(false);
  const [problemesSeuls, setProblemesSeuls] = useState(false);
  const champs = CHAMPS[props.type];

  async function choisir(e: ChangeEvent<HTMLInputElement>) {
    setFichier(null);
    setErreurLecture("");
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      if (f.size > TAILLE_MAX_OCTETS) throw new Error("Fichier trop volumineux : 1 Mo maximum");
      const lu = lireFichierCsv(new Uint8Array(await f.arrayBuffer()));
      setFichier(lu);
      setCorrespondance(proposerCorrespondance(lu.entetes, champs));
    } catch (err) {
      setErreurLecture(err instanceof Error ? err.message : "Fichier illisible");
    }
  }

  const analyse = useMemo((): Ligne[] => {
    if (!fichier) return [];
    if (props.type === "clients") return analyserClients(fichier.lignes, correspondance, props.existants) as unknown as Ligne[];
    if (props.type === "catalogue") return analyserArticles(fichier.lignes, correspondance, props.existants, props.franchise) as unknown as Ligne[];
    return analyserBalance(fichier.lignes, correspondance) as unknown as Ligne[];
  }, [fichier, correspondance, props]);

  const manquants = champs.filter((c) => c.obligatoire && (correspondance[c.cle] ?? -1) < 0);
  const problemeBalance = props.type === "balance" && fichier ? verifierCorrespondanceBalance(correspondance) : null;
  const synthese = props.type === "balance" && fichier ? synthetiserBalance(analyse as unknown as LigneAnalysee<LigneBalance | null>[]) : null;
  const enErreur = analyse.filter((l) => l.erreurs.length > 0).length;
  const doublonsFichier = analyse.filter((l) => l.erreurs.length === 0 && l.doublonFichier !== undefined).length;
  const existants = analyse.filter((l) => l.erreurs.length === 0 && l.doublonExistant !== undefined).length;
  const nouvelles = analyse.filter((l) => l.erreurs.length === 0 && l.doublonFichier === undefined && l.doublonExistant === undefined && l.valeurs !== null).length;
  const comptesNouveaux =
    props.type === "balance" && synthese ? synthese.comptes.filter((c) => !props.comptesConnus.includes(c.compte)).map((c) => c.compte) : [];

  const bloque =
    !fichier ||
    manquants.length > 0 ||
    problemeBalance !== null ||
    (props.type === "balance" ? enErreur > 0 || (synthese?.ecart ?? 1) !== 0 || (synthese?.comptes.length ?? 0) === 0 : nouvelles + (mettreAJour ? existants : 0) === 0);

  const visibles = analyse.filter((l) => !problemesSeuls || l.erreurs.length > 0 || l.avertissements.length > 0 || l.doublonFichier !== undefined);
  const colonnes = champs.filter((c) => (correspondance[c.cle] ?? -1) >= 0);

  return (
    <form action={envoyer} className="space-y-4">
      <section className="carte space-y-2">
        <h2 className="font-medium">1. Fichier</h2>
        <label className="block text-sm">
          <span className="etiquette">Fichier CSV (1 Mo et {LIGNES_MAX.toLocaleString("fr-FR")} lignes au plus)</span>
          <input type="file" name="fichier" accept=".csv,.txt,text/csv,text/plain" className="champ" onChange={choisir} required />
        </label>
        {erreurLecture && <p className="text-sm text-danger" role="alert">{erreurLecture}</p>}
        {fichier && (
          <p className="text-sm text-discret" role="status">
            {fichier.lignes.length} ligne(s) de données · encodage {LIBELLES_ENCODAGE[fichier.encodage]} · séparateur {LIBELLES_SEPARATEUR[fichier.separateur]}
          </p>
        )}
      </section>

      {fichier && (
        <section className="carte space-y-3">
          <h2 className="font-medium">2. Correspondance des colonnes</h2>
          <p className="text-sm text-discret">Proposée d'après les titres de votre fichier : corrigez-la si besoin.</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {champs.map((c) => (
              <label key={c.cle} className="text-sm">
                <span className="etiquette">
                  {c.libelle}
                  {c.obligatoire && <span className="text-danger"> *</span>}
                </span>
                <select
                  className="champ"
                  value={String(correspondance[c.cle] ?? -1)}
                  onChange={(e) => {
                    const index = Number(e.target.value);
                    setCorrespondance((avant) => {
                      const suivant = { ...avant };
                      // Une colonne ne sert qu'à un champ : on la retire de l'ancien
                      for (const k of Object.keys(suivant)) if (index >= 0 && suivant[k] === index) suivant[k] = -1;
                      suivant[c.cle] = index;
                      return suivant;
                    });
                  }}
                >
                  <option value="-1">— Ne pas importer —</option>
                  {fichier.entetes.map((t, i) => (
                    <option key={i} value={i}>{t || `Colonne ${i + 1}`}</option>
                  ))}
                </select>
                {c.aide && <span className="mt-1 block text-xs text-discret">{c.aide}</span>}
              </label>
            ))}
          </div>
          {manquants.length > 0 && (
            <p className="text-sm text-danger" role="alert">Choisissez la colonne : {manquants.map((m) => m.libelle).join(", ")}.</p>
          )}
          {problemeBalance && <p className="text-sm text-danger" role="alert">{problemeBalance}</p>}
        </section>
      )}

      {fichier && manquants.length === 0 && !problemeBalance && (
        <section className="carte space-y-3">
          <h2 className="font-medium">3. Aperçu et contrôle</h2>
          {props.type === "balance" && synthese ? (
            <div className="space-y-2 text-sm">
              <p>
                Total débit <strong>{eur(synthese.totalDebit)}</strong> · total crédit <strong>{eur(synthese.totalCredit)}</strong> ·{" "}
                {synthese.ecart === 0 ? (
                  <span className="pastille border-succes text-succes">équilibrée</span>
                ) : (
                  <span className="pastille border-danger text-danger">écart {eur(synthese.ecart)}</span>
                )}
              </p>
              {synthese.resultat !== 0 && (
                <p className="text-discret">
                  Comptes de charges et produits regroupés : {synthese.resultat > 0 ? "bénéfice" : "perte"} de {eur(Math.abs(synthese.resultat))} repris
                  en {synthese.resultat > 0 ? "120000" : "129000"} (résultat de l'exercice précédent, à affecter).
                </p>
              )}
              {comptesNouveaux.length > 0 && (
                <p className="text-discret">Comptes absents du plan, ajoutés sous leur racine : {comptesNouveaux.join(", ")}.</p>
              )}
              {enErreur > 0 && <p className="text-danger">{enErreur} ligne(s) en erreur : la balance se reprend entière, corrigez le fichier.</p>}
              <details>
                <summary className="cursor-pointer">Soldes repris ({synthese.comptes.length} comptes)</summary>
                <table className="tableau mt-2">
                  <thead><tr><th>Compte</th><th className="num">Débit</th><th className="num">Crédit</th></tr></thead>
                  <tbody>
                    {synthese.comptes.map((c) => (
                      <tr key={c.compte}><td>{c.compte}</td><td className="num">{c.debit ? eur(c.debit) : ""}</td><td className="num">{c.credit ? eur(c.credit) : ""}</td></tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </div>
          ) : (
            <ul className="text-sm">
              <li><strong>{nouvelles}</strong> nouvelle(s) ligne(s) à importer</li>
              {existants > 0 && <li><strong>{existants}</strong> déjà enregistrée(s) (même {props.type === "clients" ? "SIREN ou même nom" : "désignation"})</li>}
              {doublonsFichier > 0 && <li><strong>{doublonsFichier}</strong> en double dans le fichier (seule la première est gardée)</li>}
              {enErreur > 0 && <li className="text-danger"><strong>{enErreur}</strong> ligne(s) en erreur, non importée(s)</li>}
            </ul>
          )}

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={problemesSeuls} onChange={(e) => setProblemesSeuls(e.target.checked)} />
            Afficher seulement les lignes à vérifier
          </label>
          <div className="overflow-x-auto">
            <table className="tableau">
              <thead>
                <tr>
                  <th>Ligne</th>
                  {colonnes.map((c) => <th key={c.cle}>{c.libelle}</th>)}
                  <th>Contrôle</th>
                </tr>
              </thead>
              <tbody>
                {visibles.slice(0, MAX_APERCU).map((l) => {
                  const s = statut(l, mettreAJour);
                  const brute = fichier.lignes[l.ligne - 2] ?? [];
                  return (
                    <tr key={l.ligne}>
                      <td className="tabular-nums">{l.ligne}</td>
                      {colonnes.map((c) => {
                        const cle = c.cle === "categorie" ? "est_professionnel" : c.cle;
                        const v = l.valeurs && cle in l.valeurs ? l.valeurs[cle] : brute[correspondance[c.cle]];
                        return <td key={c.cle}>{afficher(v)}</td>;
                      })}
                      <td className={`min-w-48 text-xs ${s.classe}`}>{s.texte}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {visibles.length > MAX_APERCU && <p className="mt-2 text-xs text-discret">{visibles.length - MAX_APERCU} ligne(s) de plus non affichée(s).</p>}
          </div>
        </section>
      )}

      {fichier && (
        <section className="carte space-y-3">
          <h2 className="font-medium">4. Import</h2>
          {props.type === "balance" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">
                <span className="etiquette">Date des à-nouveaux (1er jour de votre premier exercice dans l'application)</span>
                <input type="date" name="date_reprise" defaultValue={props.dateParDefaut} className="champ" required />
              </label>
              {props.repriseExistante && (
                <label className="flex items-center gap-2 pt-5 text-sm">
                  <input type="checkbox" name="remplacer" />
                  Remplacer la reprise existante
                </label>
              )}
            </div>
          ) : (
            <fieldset className="space-y-1 text-sm">
              <legend className="etiquette">Lignes déjà enregistrées</legend>
              <label className="flex items-center gap-2">
                <input type="radio" name="doublons" value="ignorer" checked={!mettreAJour} onChange={() => setMettreAJour(false)} />
                Les ignorer (rien n'est modifié)
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="doublons" value="mettre_a_jour" checked={mettreAJour} onChange={() => setMettreAJour(true)} />
                Les mettre à jour avec les valeurs du fichier{props.type === "clients" ? " (les cases vides ne remplacent rien)" : ""}
              </label>
            </fieldset>
          )}
          <input type="hidden" name="correspondance" value={JSON.stringify(correspondance)} />
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className="btn-primaire" disabled={bloque || enCours} aria-busy={enCours}>
              {enCours ? "Import en cours…" : props.type === "balance" ? "Reprendre la balance" : "Importer"}
            </button>
            {etat.erreur && <p className="text-sm text-danger" role="alert">{etat.erreur}</p>}
            {etat.ok && !etat.erreur && <p className="text-sm text-succes" role="status">{etat.ok}</p>}
          </div>
          <p className="text-xs text-discret">L'import est fait en une seule fois : en cas d'erreur, rien n'est enregistré.</p>
        </section>
      )}
    </form>
  );
}
