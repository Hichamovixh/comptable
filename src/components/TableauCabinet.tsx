"use client";

import { useMemo, useState, type ReactNode } from "react";
import { changerEntreprise } from "@/app/bienvenue/actions";
import {
  anciennete, CLES_TRI, etatCloture, FILTRES, filtrer, libelleExercice, libellePeriodeTva, pointsAttention, sensParDefaut,
  totaux, trier, tvaNette, urlFec, type CleTri, type Filtre, type LigneCabinet, type Sens,
} from "@/lib/cabinet";
import { dateFr, eur } from "@/lib/format";

const LIBELLE_TRI: Record<CleTri, string> = {
  nom: "Nom",
  attention: "Points à traiter",
  ca: "CA HT",
  resultat: "Résultat",
  tva: "TVA nette",
  activite: "Dernière activité",
};

const ROLE: Record<string, string> = { proprietaire: "Propriétaire", admin: "Admin", membre: "Membre", comptable: "Expert-comptable" };

type Props = { lignes: LigneCabinet[]; courante: string; maintenant: string };

export function TableauCabinet({ lignes, courante, maintenant }: Props) {
  const [recherche, setRecherche] = useState("");
  const [filtre, setFiltre] = useState<Filtre>("toutes");
  const [tri, setTri] = useState<CleTri>("attention");
  const [sens, setSens] = useState<Sens>(sensParDefaut("attention"));

  const visibles = useMemo(() => trier(filtrer(lignes, recherche, filtre), tri, sens), [lignes, recherche, filtre, tri, sens]);
  const t = totaux(lignes);
  const now = new Date(maintenant);

  const choisirTri = (cle: CleTri) => {
    if (cle === tri) setSens(sens === "asc" ? "desc" : "asc");
    else {
      setTri(cle);
      setSens(sensParDefaut(cle));
    }
  };

  const entete = { tri, sens, surTri: choisirTri };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Resume libelle="Entreprises" valeur={t.entreprises} />
        <Resume libelle="Avec points à traiter" valeur={t.aTraiter} alerte={t.aTraiter > 0} />
        <Resume libelle="Exercices à clôturer" valeur={t.aCloturer} alerte={t.aCloturer > 0} />
        <Resume libelle="Justificatifs manquants" valeur={t.sansJustificatif} alerte={t.sansJustificatif > 0} />
      </div>

      <div className="carte flex flex-wrap items-end gap-3 py-3">
        <div className="min-w-48 flex-1">
          <label className="etiquette" htmlFor="cabinet-recherche">Rechercher</label>
          <input id="cabinet-recherche" type="search" className="champ" placeholder="Raison sociale ou SIREN" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
        </div>
        <div>
          <label className="etiquette" htmlFor="cabinet-filtre">Afficher</label>
          <select id="cabinet-filtre" className="champ" value={filtre} onChange={(e) => setFiltre(e.target.value as Filtre)}>
            {FILTRES.map((f) => <option key={f.valeur} value={f.valeur}>{f.libelle}</option>)}
          </select>
        </div>
        <div>
          <label className="etiquette" htmlFor="cabinet-tri">Trier par</label>
          <div className="flex gap-1">
            <select id="cabinet-tri" className="champ" value={tri} onChange={(e) => { const c = e.target.value as CleTri; setTri(c); setSens(sensParDefaut(c)); }}>
              {CLES_TRI.map((c) => <option key={c} value={c}>{LIBELLE_TRI[c]}</option>)}
            </select>
            <button type="button" className="btn px-2" onClick={() => setSens(sens === "asc" ? "desc" : "asc")} aria-label={sens === "asc" ? "Ordre croissant (inverser)" : "Ordre décroissant (inverser)"} title="Inverser l'ordre">
              <span aria-hidden>{sens === "asc" ? "▲" : "▼"}</span>
            </button>
          </div>
        </div>
      </div>

      <p className="sr-only" role="status">{visibles.length} entreprise(s) affichée(s)</p>

      {visibles.length === 0 ? (
        <div className="carte border-dashed py-6 text-center text-sm text-discret">Aucune entreprise ne correspond à ces critères.</div>
      ) : (
        <>
          {/* Ordinateur : tableau */}
          <div className="carte hidden overflow-x-auto p-0 lg:block">
            <table className="tableau">
              <thead>
                <tr>
                  <EnteteTri {...entete} cle="nom">Entreprise</EnteteTri>
                  <EnteteTri {...entete} cle="ca" className="text-right">CA HT</EnteteTri>
                  <EnteteTri {...entete} cle="resultat" className="text-right">Résultat</EnteteTri>
                  <EnteteTri {...entete} cle="attention">À traiter</EnteteTri>
                  <EnteteTri {...entete} cle="tva" className="text-right">TVA</EnteteTri>
                  <th>Clôture N-1</th>
                  <EnteteTri {...entete} cle="activite">Activité</EnteteTri>
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((l) => (
                  <tr key={l.entreprise_id} className={l.entreprise_id === courante ? "bg-accent/5" : undefined}>
                    <td className="min-w-44">
                      <Identite l={l} courante={l.entreprise_id === courante} />
                    </td>
                    <td className="num">{eur(l.ca_ht)}</td>
                    <td className={`num ${l.resultat < 0 ? "text-danger" : ""}`}>{eur(l.resultat)}</td>
                    <td><PointsATraiter l={l} /></td>
                    <td className="num"><Tva l={l} /></td>
                    <td><Cloture l={l} /></td>
                    <td className="whitespace-nowrap text-xs text-discret" title={l.derniere_activite ? new Date(l.derniere_activite).toLocaleString("fr-FR") : undefined}>
                      {anciennete(l.derniere_activite, now)}
                    </td>
                    <td><Actions l={l} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile et tablette : cartes */}
          <ul className="space-y-3 lg:hidden" aria-label="Entreprises suivies">
            {visibles.map((l) => (
              <li key={l.entreprise_id} className={`carte space-y-3 ${l.entreprise_id === courante ? "border-accent" : ""}`}>
                <Identite l={l} courante={l.entreprise_id === courante} />
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                  <div><dt className="etiquette mb-0">CA HT</dt><dd className="tabular-nums">{eur(l.ca_ht)}</dd></div>
                  <div><dt className="etiquette mb-0">Résultat</dt><dd className={`tabular-nums ${l.resultat < 0 ? "text-danger" : ""}`}>{eur(l.resultat)}</dd></div>
                  <div><dt className="etiquette mb-0">TVA</dt><dd><Tva l={l} /></dd></div>
                  <div><dt className="etiquette mb-0">Clôture N-1</dt><dd><Cloture l={l} /></dd></div>
                  <div className="col-span-2"><dt className="etiquette mb-0">À traiter</dt><dd><PointsATraiter l={l} /></dd></div>
                  <div className="col-span-2"><dt className="etiquette mb-0">Dernière activité</dt><dd className="text-discret">{anciennete(l.derniere_activite, now)}</dd></div>
                </dl>
                <Actions l={l} />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function EnteteTri({ cle, tri, sens, surTri, children, className }: { cle: CleTri; tri: CleTri; sens: Sens; surTri: (c: CleTri) => void; children: ReactNode; className?: string }) {
  const actif = tri === cle;
  return (
    <th className={className} aria-sort={actif ? (sens === "asc" ? "ascending" : "descending") : undefined}>
      <button type="button" className="inline-flex items-center gap-1 uppercase hover:text-texte" onClick={() => surTri(cle)}>
        {children}
        <span aria-hidden className={actif ? "text-accent" : "opacity-30"}>{actif && sens === "asc" ? "▲" : "▼"}</span>
      </button>
    </th>
  );
}

function Resume({ libelle, valeur, alerte }: { libelle: string; valeur: number; alerte?: boolean }) {
  return (
    <div className="carte py-3">
      <p className="etiquette mb-0">{libelle}</p>
      <p className={`text-lg font-semibold tabular-nums ${alerte ? "text-danger" : ""}`}>{valeur}</p>
    </div>
  );
}

function Identite({ l, courante }: { l: LigneCabinet; courante: boolean }) {
  return (
    <div>
      <p className="font-medium">
        {l.raison_sociale}
        {courante && <span className="pastille ml-1 border-accent text-accent">ouverte</span>}
      </p>
      <p className="text-xs text-discret">
        {l.forme_juridique} · SIREN {l.siren.replace(/(\d{3})(\d{3})(\d{3})/, "$1 $2 $3")} · {ROLE[l.role] ?? l.role}
        {!l.abonnement_valide && <span className="text-danger"> · abonnement inactif</span>}
      </p>
      <p className="text-xs text-discret">
        {libelleExercice(l.exercice_debut, l.exercice_fin)} : {dateFr(l.exercice_debut)} → {dateFr(l.exercice_fin)}
      </p>
    </div>
  );
}

function PointsATraiter({ l }: { l: LigneCabinet }) {
  const points = [
    { n: l.operations_a_traiter, texte: "op. bancaire(s) non rapprochée(s)" },
    { n: l.depenses_sans_justificatif, texte: "dépense(s) sans justificatif" },
    { n: l.factures_brouillon, texte: "facture(s) en brouillon" },
  ].filter((p) => p.n > 0);
  if (pointsAttention(l) === 0) return <span className="text-xs text-succes">✓ Rien à traiter</span>;
  return (
    <ul className="space-y-0.5 text-xs">
      {points.map((p) => (
        <li key={p.texte}><strong className="tabular-nums">{p.n}</strong> {p.texte}</li>
      ))}
      {points.length === 0 && <li className="text-discret">Clôture à faire</li>}
    </ul>
  );
}

function Tva({ l }: { l: LigneCabinet }) {
  const net = tvaNette(l);
  if (net === null) return <span className="text-xs text-discret">Franchise</span>;
  return (
    <span className="inline-flex flex-col lg:items-end">
      <span className="tabular-nums" title={`Collectée ${eur(l.tva_collectee)} − déductible ${eur(l.tva_deductible)}`}>
        {net >= 0 ? eur(net) : `${eur(-net)} (crédit)`}
      </span>
      <span className="text-xs text-discret">{libellePeriodeTva(l)}</span>
    </span>
  );
}

function Cloture({ l }: { l: LigneCabinet }) {
  const e = etatCloture(l);
  if (e === "aucun") return <span className="text-xs text-discret">Premier exercice</span>;
  const annee = l.precedent_fin ? `${l.precedent_fin.slice(0, 4)}` : "";
  return e === "cloture" ? (
    <span className="pastille whitespace-nowrap border-succes text-succes">Clôturé {annee}</span>
  ) : (
    <span className="pastille whitespace-nowrap border-danger text-danger">À clôturer {annee}</span>
  );
}

function Actions({ l }: { l: LigneCabinet }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 lg:flex-col lg:items-stretch">
      <form action={changerEntreprise}>
        <input type="hidden" name="entreprise_id" value={l.entreprise_id} />
        <button type="submit" className="btn-primaire px-2.5 py-1 text-xs" aria-label={`Ouvrir ${l.raison_sociale}`}>Ouvrir</button>
      </form>
      {l.precedent_debut && l.precedent_fin && (
        <a className="btn whitespace-nowrap px-2.5 py-1 text-xs" href={urlFec(l.entreprise_id, l.precedent_debut, l.precedent_fin)} download aria-label={`Télécharger le FEC ${libelleExercice(l.precedent_debut, l.precedent_fin).replace("Exercice ", "")} de ${l.raison_sociale}`}>
          FEC {libelleExercice(l.precedent_debut, l.precedent_fin).replace("Exercice ", "")}
        </a>
      )}
      <a className="btn whitespace-nowrap px-2.5 py-1 text-xs" href={urlFec(l.entreprise_id, l.exercice_debut, l.exercice_fin)} download aria-label={`Télécharger le FEC ${libelleExercice(l.exercice_debut, l.exercice_fin).replace("Exercice ", "")} (en cours) de ${l.raison_sociale}`}>
        FEC {libelleExercice(l.exercice_debut, l.exercice_fin).replace("Exercice ", "")}
      </a>
    </div>
  );
}
