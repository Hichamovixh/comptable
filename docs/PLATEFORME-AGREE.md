# Facture électronique : raccordement à une plateforme agréée (PA)

L'application ne devient pas plateforme agréée : elle se branche par API sur une PA partenaire orientée éditeurs.
Elle produit déjà des Factur-X EN 16931 valides (PDF/A-3 + XML CII) archivés côté serveur ; la PA les achemine,
tient l'annuaire, fait remonter les statuts du cycle de vie et transmet à l'administration les données exigées.

> **Partenaire non encore choisi.** Le fichier `src/lib/pa/partenaire.ts` contient une hypothèse générique REST/JSON
> qui ne décrit l'API d'aucune plateforme réelle. Il doit être aligné sur la documentation du partenaire retenu
> avant toute mise en production (voir « Brancher le partenaire réel »).

## Calendrier réglementaire (rappel)

| Date | Obligation |
|---|---|
| 1er septembre 2026 | **Réception** des factures électroniques pour toutes les entreprises assujetties ; émission pour les grandes entreprises et ETI |
| 1er septembre 2027 | **Émission** et e-reporting pour les PME, TPE et micro-entreprises |

Vérifiez les dates et le détail des obligations sur impots.gouv.fr au moment de la mise en service : le calendrier a déjà été modifié par le passé.

## Architecture

```
                         ┌─────────────────────── src/lib/pa/ ───────────────────────┐
 Fiche facture ──► pa-actions ──► transmission.ts ──► FournisseurPA ──┬─ simulateur.ts (défaut hors prod, CI)
 Factures reçues ─► actions ───► reception.ts                         └─ http.ts ──► partenaire.ts (mapping API)
 Webhook /api/pa/webhook ──► signature.ts + reception.ts / _pa_maj_statut
 Tâche quotidienne ──► synchroniserPA()  (statuts, reprise des dépôts, encaissements, réponses)
                         └────────────────────────────────────────────────────────────┘
```

| Fichier | Rôle |
|---|---|
| `types.ts` | Interface `FournisseurPA`, statuts normés (codes 200 à 213), `ErreurPA` (erreurs traduites, définitives ou techniques) |
| `index.ts` (server-only) | Choix du fournisseur d'après les variables serveur |
| `simulateur.ts` | Plateforme simulée, déterministe, sans réseau ni état |
| `http.ts` | Transport HTTP générique : URL https, authentification, délai (15 s), une nouvelle tentative pour les requêtes rejouables, traduction des erreurs, journal sans secret |
| `partenaire.ts` | **Seul fichier propre au partenaire** : chemins, formats, statuts, webhooks |
| `signature.ts` | HMAC-SHA256 de « horodatage.corps », comparaison en temps constant, fenêtre de 5 minutes |
| `lecture-cii.ts` | Parseur XML défensif (pas de DTD/entités, taille et profondeur bornées) et lecture des données CII |
| `extraction-pdf.ts` | Extraction de `factur-x.xml` d'un PDF (flux Flate décompressé par zlib, sortie bornée) |
| `transmission.ts` / `reception.ts` (server-only) | Orchestration avec Supabase |
| `demonstration.ts` | Factures fournisseurs fictives (Factur-X complets) pour le simulateur |

### Base de données (`supabase/migrations/0020_plateforme_agreee.sql`)

- `pa_parametres` : activation et adresse de facturation électronique (table séparée : aucune colonne ajoutée à
  `entreprises`, exposée par la page publique). Lecture par les membres, écriture par les administrateurs.
- `pa_transmissions` : facture émise, fournisseur, identifiant PA, statut courant, historique horodaté (jsonb),
  dernière erreur, tentatives. Une seule transmission vivante par facture (index unique partiel, renvoi seulement
  après `rejetee`). Aucune écriture directe des utilisateurs : `demander_transmission_pa()` (rôle en écriture,
  facture émise, PA activée) crée la ligne « a_deposer » ; les statuts sont écrits par `_pa_enregistrer_depot`,
  `_pa_echec_depot`, `_pa_maj_statut` (service_role uniquement, EXECUTE révoqué pour public/anon/authenticated).
  `_pa_maj_statut` est idempotente par événement, conserve un statut final (refusée, rejetée, encaissée) et ignore,
  pour le statut courant, un événement plus ancien (il reste dans l'historique).
- `factures_recues` : contenu écrit par `_pa_enregistrer_facture_recue` (serveur, unique par entreprise / plateforme /
  identifiant). L'utilisateur ne fait que `accepter_facture_recue()` (dépense pré-remplie dans la même transaction,
  TVA intégrée à la charge en franchise, avoirs et devises étrangères refusés) ou `refuser_facture_recue()` (motif
  obligatoire). Fichiers dans le bucket privé `factures_recues` (dossier = entreprise, lecture par les membres,
  aucun dépôt par les utilisateurs).
- `pa_evenements` : événements webhook traités (idempotence), illisibles par les utilisateurs.
- Triggers `_pa_meme_entreprise` : une transmission ne vise qu'une facture de la même entreprise, une facture reçue
  qu'une dépense de la même entreprise.
- Limite d'usage `transmission_pa` : 300 dépôts par jour et par entreprise (`src/lib/usage.ts`).

Scénarios SQL : `supabase/tests/140_scenario_pa_transmissions.sql`, `141_scenario_pa_factures_recues.sql`.
Tests unitaires : `src/lib/pa/*.test.ts` (parseur CII et extraction PDF, signature, simulateur, transport HTTP et mapping).

### Flux

**Émission.** Fiche facture → « Transmettre » : contrôle par la session (RLS), `demander_transmission_pa`, quota,
recherche du client dans l'annuaire (SIREN du client figé à l'émission), Factur-X archivé, dépôt avec clé
d'idempotence = identifiant de transmission. Erreur technique → reste « à déposer » (bouton « Réessayer », reprise
automatique quotidienne, 5 essais) ; refus de la PA → « rejetée » (renvoi possible). Clients sans SIREN
(particuliers, étrangers) : hors facture électronique (e-reporting, non traité ici).

**Statuts.** Poussés par webhook et relus chaque jour (`/api/cron/quotidien`) ; bouton « Actualiser le statut ».
Quand une facture transmise est soldée, l'encaissement est déclaré (statut « encaissée », obligatoire pour les
prestations de services).

**Réception.** Webhook « facture reçue » → entreprise retrouvée par son adresse électronique déclarée (ou son SIREN,
s'il n'y a qu'une entreprise active avec ce SIREN), fichier téléchargé si absent du webhook, XML lu (extrait du PDF
ou XML seul ; UBL refusé : demander au partenaire de livrer en Factur-X/CII), fichier déposé, ligne créée. Page
« Factures reçues » : aperçu PDF (URL signée 10 min), accepter → dépense (PDF copié en justificatif), refuser → motif.
La décision est transmise au fournisseur par la PA (reprise quotidienne en cas d'échec).

### Webhook `POST /api/pa/webhook`

- 503 si la PA, `PA_WEBHOOK_SECRET` ou `SUPABASE_SECRET_KEY` ne sont pas configurés ;
- 413 au-delà de ~13,4 Mo ; 401 si signature ou horodatage invalide (aucun détail renvoyé) ; 400 si illisible ;
- 200 si l'événement est déjà traité (`pa_evenements`), ou traité avec succès ;
- 422 si l'événement n'est pas enregistrable (destinataire inconnu, facture illisible) : à examiner chez le partenaire ;
- 500 en cas d'erreur temporaire (la PA réessaie ; le traitement est idempotent).

Format générique (simulateur) : en-têtes `x-pa-horodatage` (secondes Unix) et `x-pa-signature: sha256=<hex>`,
corps `{"id","type":"statut","identifiant","statut","le","message"}` ou
`{"id","type":"facture_recue","identifiant","destinataire","fichier":{"base64","type","nom"}}`.

## Variables (serveur uniquement, jamais `NEXT_PUBLIC_`)

| Variable | Rôle |
|---|---|
| `PA_FOURNISSEUR` | `simulateur`, ou nom technique du partenaire (minuscules, ex. `iopole`) → client HTTP. Absent : simulateur hors production et en CI, aucun raccordement en production |
| `PA_API_URL` | URL de base de l'API (https obligatoire, http accepté seulement pour localhost) |
| `PA_API_KEY` | Clé d'API (jamais journalisée) |
| `PA_WEBHOOK_SECRET` | Secret de signature des webhooks (obligatoire pour recevoir) |
| `PA_LIBELLE` | Nom affiché (facultatif) |
| `PA_DELAI_MS` | Délai maximal d'un appel, 1000 à 60000 (facultatif, 15000) |

`SUPABASE_SECRET_KEY` est requise (écriture des statuts, dépôt des fichiers reçus). `CRON_SECRET` pour la synchronisation quotidienne.

## Simulateur

Cycle de vie déduit du temps écoulé depuis le dépôt : déposée → émise (+1 min) → reçue (+2 min) → mise à disposition
(+5 min) → approuvée (+1 h), puis encaissée à la déclaration. Cas d'erreur déterministes : TTC en **,13 €** → refusée ;
TTC en **,66 €** → rejetée ; destinataire dont le SIREN commence par **999** → absent de l'annuaire. Bouton « Recevoir
des factures de démonstration » sur la page Factures reçues (3 fournisseurs fictifs, Factur-X complets).

Le simulateur peut être forcé en production (`PA_FOURNISSEUR=simulateur`, recette) : l'interface affiche alors
« Mode simulation : aucune facture n'est réellement transmise ».

## Choisir une plateforme agréée

Critères :

1. **Immatriculation définitive** sur la liste officielle des PA (impots.gouv.fr), pas seulement « sous réserve ».
2. **API pour éditeurs** documentée : dépôt Factur-X, statuts complets 200 à 213, annuaire, webhooks signés, bac à sable.
3. **Modèle multi-clients** : un compte éditeur, des entreprises clientes rattachées par mandat, raccordement à
   l'annuaire géré par API (sans démarche manuelle de chaque client).
4. **Formats** : réception livrée en Factur-X ou CII (conversion UBL faite par la PA).
5. **E-reporting** (B2C, international, paiements) pris en charge à partir des données transmises.
6. Tarification à la facture compatible avec les offres Solo/Pro, SLA, hébergement UE, archivage, réversibilité,
   sous-traitance RGPD.

## Brancher le partenaire réel

1. Obtenir l'accès au bac à sable et la documentation API.
2. Dans `src/lib/pa/partenaire.ts` **uniquement** : authentification (`entetesAuthentification`), chemins et formats
   de chaque `requete…` / `lire…`, `CORRESPONDANCE_STATUTS`, `ENTETES_WEBHOOK` et `interpreterWebhookPartenaire`.
   Si la signature du partenaire n'est pas un HMAC-SHA256 de « horodatage.corps », adapter `verifierWebhook` dans
   `http.ts` (en gardant la comparaison en temps constant et la fenêtre anti-rejeu).
3. Compléter `src/lib/pa/http.test.ts` avec des réponses réelles anonymisées du bac à sable ; `npm test`.
4. Configurer sur l'environnement de recette : `PA_FOURNISSEUR=<nom>`, `PA_API_URL`, `PA_API_KEY`,
   `PA_WEBHOOK_SECRET` ; déclarer chez le partenaire l'URL `https://<domaine>/api/pa/webhook`.
5. Recette : activer une entreprise de test, vérifier l'annuaire, transmettre une facture, suivre les statuts jusqu'à
   « encaissée », recevoir une facture, l'accepter, en refuser une autre ; rejouer un webhook (réponse 200 « déjà
   traité ») et un webhook altéré (401).
6. Rattachement des clients à l'annuaire : selon le partenaire, à automatiser à l'activation (paramètres) — non
   implémenté tant que l'API n'est pas connue.

## Checklist de mise en conformité

**Avant le 1er septembre 2026 (réception)**
- [ ] Partenaire PA choisi, contrat et accord de sous-traitance signés
- [ ] `partenaire.ts` aligné, tests et recette passés sur le bac à sable
- [ ] Variables `PA_…` configurées en production, webhook déclaré et testé
- [ ] Entreprises clientes raccordées à l'annuaire (adresse électronique = SIREN)
- [ ] Information des clients : activation dans Paramètres, page Factures reçues, aide

**Avant le 1er septembre 2027 (émission)**
- [ ] Transmission des factures émises activée par défaut pour les clients professionnels français
- [ ] Mentions nouvelles obligatoires vérifiées sur les Factur-X (SIREN du client, adresse de livraison, nature
      de l'opération, option TVA sur les débits) — déjà présentes pour la plupart, à revalider sur la norme en vigueur
- [ ] E-reporting des opérations B2C et internationales et des données de paiement (via la PA) — non implémenté
- [ ] Statut « encaissée » systématique pour les prestations de services (déclaration automatique en place)
- [ ] Procédure support : rejet, litige, facture reçue illisible (réponse 422 du webhook)

## Limites actuelles

- Aucune API de PA réelle n'a été testée : seul le simulateur est fonctionnel de bout en bout.
- E-reporting (B2C, international, paiements) non couvert.
- Factures reçues au format UBL refusées ; avoirs fournisseurs et factures en devise à saisir à la main.
- Le simulateur est sans état : le statut « encaissée » déclaré n'apparaît pas dans sa consultation (l'application le
  conserve car c'est un statut final).
