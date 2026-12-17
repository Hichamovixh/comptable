# Compta — devis, factures, TVA et comptabilité pour SASU, SAS, SARL, EURL, EI

SaaS multi-entreprises : une entreprise gère seule devis, factures, encaissements, dépenses,
TVA et comptabilité en partie double, puis transmet un FEC à son expert-comptable (ou l'invite en lecture seule).

Stack : Next.js 16 (App Router, Server Actions, `proxy.ts`), TypeScript strict, Tailwind 4, Supabase (Postgres + RLS, Auth, Storage).

## Fonctionnalités

| Module | Ce qui est fait |
|---|---|
| **Site public** | Accueil, `/tarifs`, pages légales (voir « Site public et lancement »), robots.txt, sitemap, image Open Graph. Espace client sous `/tableau-de-bord` |
| Comptes | Inscription email/mot de passe, confirmation, mot de passe oublié, multi-entreprises, sélecteur d'entreprise |
| Onboarding | SIREN → pré-remplissage via l'annuaire public (raison sociale, adresse, APE), contrôle de Luhn, n° TVA intracom calculé |
| **Démarrage sans friction** | Assistant « Pour bien démarrer » sur le tableau de bord (étapes calculées depuis les données, masquable) ; import CSV des clients et du catalogue (séparateur et encodage détectés, correspondance des colonnes proposée et modifiable, aperçu avec erreurs ligne par ligne, dédoublonnage SIREN puis nom normalisé, ignorer / mettre à jour, une seule transaction, 1 Mo / 2 000 lignes, modèles CSV) ; reprise d'une balance N-1 contrôlée (équilibre, comptes connus ou créés sous leur racine, à-nouveaux en journal AN) |
| **Santé de l'installation** | `/api/sante` (public, sans donnée sensible : base joignable, version du schéma via `version_schema()`, variables obligatoires présentes oui / non) ; `npm run verifier:prod -- https://mon-site.fr` (santé, en-têtes de sécurité dont CSP et HSTS, HTTPS, robots, connexion) |
| Équipe | Rôles propriétaire / admin / membre / **expert-comptable (lecture seule)**, invitations par email |
| **Espace cabinet** | `/cabinet` (menu « Cabinet », visible dès 2 entreprises ou un accès expert-comptable) : un expert-comptable invité par plusieurs clients les suit sur un seul écran — exercice en cours, CA HT et résultat à date, opérations bancaires non rapprochées, dépenses sans justificatif (N et N-1), factures en brouillon, TVA nette de la période en cours (mois en réel normal, année en réel simplifié), clôture du dernier exercice terminé (clôturé / à clôturer), dernière activité ; recherche nom/SIREN, filtres, tri ; « Ouvrir » bascule l'entreprise courante ; export FEC direct par entreprise (`/api/fec?entreprise=…`, appartenance vérifiée). Une seule requête : fonction SQL `cabinet_synthese()` (SECURITY INVOKER, RLS appliquée). Encart explicatif côté client dans Équipe |
| **Pilotage** | Graphique du CA HT sur 12 mois comparé à N-1 ; prévision de trésorerie à 90 jours (factures, récurrences, dépenses, TVA, acomptes d'IS, dépenses courantes moyennes) avec alerte de point bas ; simulateur salaire / dividendes du président de SASU (taux 2026 : PFU 31,4 %, IS 15/25 %, hypothèses modifiables, répartition optimale) |
| **Documents à l'image de l'entreprise** | Paramètres › Présentation des documents : logo PNG/JPEG (2 Mo, type contrôlé par signature d'octets, ré-encodé par sharp en PNG sRGB aplati sur fond blanc et sans métadonnées, bucket privé `logos` par entreprise, remplacement et suppression), couleur d'accent (palette ou code hexadécimal, contraste ≥ 4,5:1 sur blanc contrôlé aussi en base), textes d'introduction et de conclusion par défaut des devis et factures, escompte et mode de règlement préféré, pied de page libre. Appliqués au PDF Factur-X (validé avec logo), à l'impression, au lien client (logo servi par `/p/[jeton]/logo` après validation du jeton) et aux emails HTML ; jamais à l'interface. Textes et conditions repris à la création puis figés dans chaque document ; mentions légales obligatoires non supprimables (migration `0026_documents.sql`, scénarios 200-203) |
| **QR code de virement** | Sur chaque facture (PDF Factur-X, impression, lien client) : QR code SEPA (norme EPC) pré-remplissant bénéficiaire, IBAN, montant et référence dans l'application bancaire du client |
| **Factures récurrentes** | Mensuel, trimestriel ou annuel, jour fixe, date de fin ; « {periode} » remplacé automatiquement (« décembre 2026 », « T1 2027 ») ; émission et envoi automatiques ou brouillon à valider ; rattrapage si une exécution est manquée, sans doublon ; « Rendre récurrente » depuis une facture ; revenu récurrent mensuel affiché |
| **Relances** | 3 paliers (J+3 courtois, J+15 ferme avec pénalités et 40 €, J+30 avant recouvrement), liste « à relancer » et encart sur le tableau de bord, relance en un clic (messagerie, email direct, ou notée par téléphone/courrier), relances automatiques optionnelles, historique |
| **Envoi et signature** | Bouton « Envoyer » : lien sécurisé unique (sans compte pour le client), message prêt, ouverture dans la messagerie, WhatsApp ou envoi direct avec le Factur-X joint (si Resend est configuré). Page client : consultation, téléchargement du PDF, **acceptation du devis en ligne** (« Bon pour accord », nom, date, IP) ou refus motivé. Suivi : envoyé le, consulté N fois, accepté par |
| **Saisie rapide** | Client créé directement depuis le devis/la facture (recherche dans l'annuaire officiel par nom ou SIREN), puis réutilisé partout ; catalogue de prestations mémorisé automatiquement (prix, unité, TVA proposés à la frappe) ; « Reprendre le dernier » recopie les lignes de la dernière facture du client ; fiche client avec historique, CA et reste dû |
| **TVA internationale** | Régime porté par le client (proposé selon le pays) : UE services en autoliquidation (art. 283-2 CGI, Factur-X catégorie AE), livraison intracommunautaire (262 ter I, K, pays de livraison), export / hors UE (G) ; TVA forcée à 0 % dans l'éditeur et côté serveur, mention légale automatique, n° de TVA du client UE exigé à l'émission, régime figé dans la facture |
| **Immobilisations** | Dépense sur un compte d'immobilisation (informatique, logiciel, mobilier, véhicule) → fiche créée automatiquement, plan d'amortissement linéaire prorata temporis (30/360), dotations comptabilisées à la clôture (681100 / 28xxxx) une seule fois, base figée après la 1re dotation, valeur nette au bilan |
| **Indemnités kilométriques** | Véhicules (puissance fiscale, électrique +20 %), journal des trajets (motifs fréquents, aller-retour), barème fiscal progressif sur l'année civile, note de frais mensuelle créée en dépense à rembourser (625100, sans TVA) ; trajets remboursés figés en base |
| **Lecture des justificatifs** | Photo ou PDF d'un ticket / d'une facture fournisseur lu par Claude (Opus 5.5, sortie structurée validée par schéma, repli automatique en cas de refus) : fournisseur, date, numéro, HT / TVA / TTC, taux et catégorie pré-remplis, contrôle de cohérence des montants, montants exacts conservés pour les tickets à plusieurs taux. Facultatif (`ANTHROPIC_API_KEY`), rien n'est enregistré sans validation |
| **Acomptes** | Facture d'acompte depuis un devis (% au choix, une ligne par taux de TVA, Factur-X type 386), plusieurs acomptes plafonnés au montant du devis, facture de solde qui déduit automatiquement chaque acompte émis : CA, TVA et créance client exacts |
| Devis | Numérotation auto, lignes multi-taux, statuts, PDF avec « Bon pour accord », conversion en facture en 1 clic |
| Factures | Brouillon → émission (numéro continu `FA-AAAA-0001` attribué en base, chronologie contrôlée), document figé, avoirs, duplication, encaissements partiels, retards, relance email pré-rédigée |
| **Factur-X** | PDF/A-3b + XML CII profil **EN 16931**, généré puis **archivé une seule fois par le serveur** (clé secrète ; aucun droit d'écriture des utilisateurs sur l'archive, stockage inaltérable ; sans `SUPABASE_SECRET_KEY`, PDF généré à la volée sans archive). Validé 0 erreur / 0 avertissement par Mustang : veraPDF, XSD, schematron EN 16931 et règles françaises BR-FR (flux 2, 2026). Téléchargement PDF ou XML seul |
| **Facture électronique (PA)** | Raccordement à une plateforme agréée partenaire par API (couche `src/lib/pa/`, simulateur par défaut hors production) : transmission des factures émises avec statuts du cycle de vie et historique, **factures reçues** (webhook signé, lecture du XML CII embarqué ou UBL 2.1, aperçu PDF, acceptation → dépense pré-remplie avec justificatif, avoirs fournisseurs en OD, conversion des devises, refus motivé), **e-reporting** (transactions B2C et internationales, paiements des services, par période selon le régime de TVA, versions rectificatives), synchronisation quotidienne. Voir [docs/PLATEFORME-AGREE.md](docs/PLATEFORME-AGREE.md) |
| Mentions légales | SIREN, RCS, capital, TVA, nature de l'opération, date de prestation, échéance, pénalités, indemnité 40 € (pro), art. 293 B (franchise), option débits |
| Dépenses | Saisie HT ou TTC, catégories PCG, justificatif PDF/photo (stockage privé), payée / non payée ; justificatif manquant joint après coup (« Joindre », mêmes contrôles, y compris sur période clôturée ; jamais remplacé une fois l'exercice clos, contrôle en base) |
| **Banque** | Import de relevés CSV (toutes banques FR, UTF-8/Windows-1252, débit/crédit ou montant signé) , OFX et QIF, sans doublon au réimport. Plusieurs comptes bancaires (compte 5121xx attribué, IBAN/BIC contrôlés, compte par défaut, archivage), compte du relevé détecté par l'IBAN, virements internes via 580000, IBAN du compte choisi sur la facture (QR code, Factur-X). Rapprochement assisté : suggestions facture (numéro, montant, client) et dépense (montant, fournisseur), rapprochement automatique des cas certains, création de dépense en 1 clic avec catégorie devinée (historique + règles), mouvements divers (apport, TVA, IS, rémunération…), annulation |
| **Clôture d'exercice** | Clôture par un administrateur (exercice terminé, exercices consécutifs) : résultat figé, **période verrouillée en base** (factures, encaissements, dépenses, OD ; ajout de justificatif toujours possible), à-nouveaux calculés et repris dans le FEC de l'exercice suivant, affectation du résultat (réserve légale proposée à 5 % jusqu'à 10 % du capital, dividendes, report à nouveau), réouverture avant affectation |
| **États financiers** | Compte de résultat et bilan simplifiés (équilibre contrôlé), navigation par exercice, impression, checklist de clôture (brouillons, banque, justificatifs, impayés > 90 j), comptabilisation de l'IS estimé |
| Comptabilité | Journal (VE, AC, BQ, OD, AN) généré automatiquement, balance, OD guidées (capital, compte courant, IS, TVA), **export FEC** conforme (18 colonnes, `SIRENFECAAAAMMJJ.txt`) |
| TVA | Synthèse mensuelle / trimestrielle / annuelle (CA3/CA12), exigibilité encaissements ou débits, suivi franchise |
| **Déclarations fiscales** | `/declarations` : CA3 / CA12 (CA12E) case par case depuis les écritures (ventes par taux, intracom / export selon le régime client, TVA déductible immobilisations / autres, crédit reporté, acomptes CA12), contrôles 4457 / 4456, liquidation en un clic (OD 445710 / 445660 / 445670) puis période de TVA verrouillée en base ; liasse 2033-A/B/C/D + récapitulatif 2065 (réintégrations automatiques IS et amendes, saisies mémorisées par exercice, déficits plafonnés), acomptes d'IS 2571, solde 2572 et calendrier ; impression et export CSV avec les comptes sources. Numéros de cases centralisés par millésime dans `src/lib/declarations/correspondance.ts` (**à vérifier sur le millésime en cours**) ; aucun dépôt EDI (migration `0025_declarations.sql`) |
| Pilotage | CA, charges, résultat, IS estimé (15 % / 25 %), trésorerie, à encaisser, retards, devis en attente, échéances fiscales |

Garde-fous en base (impossibles à contourner depuis le client) : RLS par appartenance à l'entreprise,
totaux recalculés en SQL, facture émise non modifiable ni supprimable, numérotation sans trou (compteur transactionnel),
encaissement ≤ reste dû, champs d'abonnement (`plan`, `essai_fin`) non modifiables par l'utilisateur.

## Site public et lancement

- Nom, accroche, offres, prix, durée d'essai, identité de l'éditeur et plateforme agréée partenaire : **uniquement** dans `src/lib/marque.ts`
  (aucun nom en dur ailleurs). Les valeurs `[À COMPLÉTER : …]` sont surlignées sur le site tant qu'elles ne sont pas remplies.
- Pages : `/` (captures réelles dans `public/apercus/`), `/tarifs`, `/legal/` mentions légales, CGU, CGV, confidentialité, accord de
  sous-traitance (art. 28 RGPD), cookies (`/legal/conditions` regroupe les documents acceptés à l'inscription). Brouillons à faire relire
  par un juriste : passer `TEXTES_LEGAUX_RELUS` à `true` ensuite.
- SEO : métadonnées et lien canonique par page (`metadonneesPage`, `src/lib/vitrine.ts`), données structurées `SoftwareApplication`
  sans note ni avis, `app/opengraph-image.tsx` (polices du dépôt).
- Emails envoyés via Resend : texte brut + HTML habillé (`src/lib/gabarit-email.ts`, en-tête et pied au nom de `MARQUE`).

## Installation

Guide détaillé de mise en ligne (Supabase, Vercel, Stripe, emails) : [docs/MISE-EN-LIGNE.md](docs/MISE-EN-LIGNE.md).

1. Créer un projet Supabase **région UE** (Frankfurt ou Paris).
2. SQL Editor → exécuter dans l'ordre `supabase/migrations/0001_init.sql` puis `0002_facturx.sql`, `0003_banque.sql`, `0004_abonnements.sql`, `0005_articles.sql`, `0006_limites_offres.sql`, `0007_partage.sql`, `0008_recurrences_relances.sql`, `0009_pilotage.sql`, `0010_cloture.sql`, `0011_acomptes.sql`, `0012_trajets.sql`, `0013_immobilisations.sql`, `0014_tva_internationale.sql`, `0015_jetons_partage_pgcrypto.sql`, `0016_audit_securite.sql`, puis les suivantes dans l'ordre des numéros (dont `0018_cabinet.sql`) — ou `supabase db push`.
3. Authentication → URL Configuration : `Site URL` = URL publique, ajouter `https://<domaine>/auth/callback` aux Redirect URLs.
4. `cp .env.example .env.local` et renseigner l'URL et la clé publishable (Project Settings → API) ; en production,
   `NEXT_PUBLIC_SITE_URL` (adresse publique du site) est **obligatoire**.
5. ```bash
   npm install
   npm run dev        # http://localhost:3000
   ```

Intégration continue (`.github/workflows/ci.yml`, à chaque push) : types, lint, tests unitaires, cohérence code ↔ base,
build, migrations + scénarios de sécurité sur PostgreSQL 17, validation Factur-X, et **test de bout en bout** (job `e2e`) :
pile Supabase locale (`supabase start`, configuration `supabase/config.toml`, confirmation d'email désactivée pour cette
pile uniquement) + application compilée + Playwright (`e2e/`).

- `npm run test:e2e` : parcours complet dans un navigateur (inscription, entreprise, paramètres, devis avec nouveau client,
  acceptation en ligne sans compte, facture, émission, Factur-X, encaissement, dépense avec justificatif, import CSV et
  rapprochement, FEC, isolement entre deux comptes, tâche quotidienne), complété par des parcours indépendants (un compte et
  une entreprise chacun) : acompte 30 % → facture de solde → avoirs plafonnés (`acomptes-avoirs`), relances par palier et
  factures récurrentes générées par la tâche quotidienne (`recurrences-relances`), clôture N-1 avec dotations, IS, verrouillage,
  affectation et à-nouveaux du FEC (`cloture`), indemnités kilométriques (`trajets`), autoliquidation UE (`tva-internationale`),
  expert-comptable en lecture seule (`equipe`), import OFX (`banque-ofx`) et plusieurs comptes bancaires avec virement interne (`multi-banques`). En local : `supabase start`, puis
  `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` (valeurs de `supabase status`),
  `NEXT_PUBLIC_SITE_URL=http://localhost:3000` et `CRON_SECRET`, `npm run build`, `npx playwright install chromium` et `npm run test:e2e` (l'application est démarrée
  si elle ne tourne pas déjà sur le port 3000).

- `npm run test:coherence` : vérifie sans base de données que chaque appel de fonction SQL, table, colonne, filtre et jointure
  utilisé par le code existe dans les migrations (et signale les jointures ambiguës).
- `npm run test:sql` (variables `PGHOST`, `PGUSER`, `PGPASSWORD`) : applique toutes les migrations et compare les refus de chaque
  scénario à `supabase/tests/attendu/` (`bash scripts/tester-sql.sh --maj` pour régénérer après un changement voulu).

Vérifications : `npm test` (lecture des relevés, suggestions, états financiers), `npm run typecheck`, `npx eslint`, `npm run build`.
Après une mise en ligne : `npm run verifier:prod -- https://mon-site.fr` (voir [docs/MISE-EN-LIGNE.md](docs/MISE-EN-LIGNE.md)).
Factur-X : `npm run test:facturx` (Java 17+ et Maven requis ; télécharge Mustang dans `.outils/`, génère les cas de `scripts/test-facturx.ts` — multi-taux avec remise, avoir, franchise + client étranger, plusieurs pages, acompte, TVA internationale, **logo** PNG transparent aplati ou JPEG, couleur et textes — et exige 0 erreur).
Tests SQL sur un Postgres local : `psql -f supabase/tests/00_stub_supabase_local.sql`, puis la migration et `10_scenario_rls_facturation.sql` sur la base `compta_test` (`COMPTA_TEST_DB=autre_base npm run test:sql` pour plusieurs exécutions en parallèle).

## Tâche quotidienne

`/api/cron/quotidien` (planifiée dans `vercel.json`, 5 h 17 UTC) génère les factures récurrentes dues, envoie celles en
envoi automatique et les relances automatiques. Elle exige `CRON_SECRET` (Vercel l'envoie automatiquement), `SUPABASE_SECRET_KEY`
et, pour les emails, `RESEND_API_KEY` + `EMAIL_EXPEDITEUR`. Idempotente : une double exécution ne crée aucun doublon.
Tests : `EMAIL_TRANSPORT=journal` enregistre les emails (destinataire, objet, texte, empreinte SHA-256 des pièces jointes)
dans la table interne `journal_emails` (clé secrète uniquement) au lieu de les envoyer ; refusé en production si
`NEXT_PUBLIC_SITE_URL` n'est pas une adresse locale (aucun email n'est alors envoyé, erreur explicite).

## Feuille de route pour la commercialisation

Priorité par impact (voir aussi les risques en bas) :

1. **Facture électronique** — réception obligatoire pour toutes les entreprises depuis le 1er septembre 2026,
   émission obligatoire pour les PME, TPE et micro-entreprises au 1er septembre 2027.
   ✅ Format Factur-X EN 16931 + archivage. Reste : raccordement API à une **plateforme agréée (PA)** partenaire
   (émission, réception, statuts du cycle de vie, e-reporting B2C/international), choix du partenaire à faire.
2. **Abonnements Stripe** : ✅ Checkout, portail client, webhook signé, lecture seule à la fin de l'essai (14 j de grâce en cas d'impayé),
   appliquée en base via la RLS. À configurer : produits/prix Stripe, endpoint webhook (`/api/stripe/webhook`, événements
   `checkout.session.completed`, `customer.subscription.*`, `invoice.paid`, `invoice.payment_failed`), portail client activé.
3. **Rapprochement bancaire** : ✅ import CSV/OFX + rapprochement assisté. Reste : synchronisation automatique via un agrégateur DSP2 agréé.
4. **Clôture annuelle** : ✅ bilan, compte de résultat, checklist, IS, clôture verrouillée, à-nouveaux, affectation du résultat.
   ✅ Amortissements. Reste : aide à la liasse 2065/2033 (dépôt EDI-TDFC via un partenaire EDI).
5. ✅ Limite d'utilisateurs par offre (Solo : 1 utilisateur + expert-comptable ; Pro : illimité), appliquée en base.
   Envoi des devis/factures par email depuis l'app (domaine d'envoi dédié, SPF/DKIM/DMARC), signature électronique des devis.
6. OCR des justificatifs, catégorisation automatique, factures récurrentes, multi-devises, export Excel.
7. Juridique : ✅ brouillons en ligne (`/legal/*`). À faire : compléter l'identité de l'éditeur dans `src/lib/marque.ts`
   et faire valider les textes par un juriste avant ouverture au public.

### Limites actuelles (à afficher aux clients)

- TVA déductible retenue à la date de paiement (prudent).
- Comptes bancaires multiples (5121xx, jusqu'à 99 par entreprise) : pas de compte en devise, pas de synchronisation bancaire automatique (import de relevés à la main).
- L'outil prépare les chiffres : il ne dépose pas les déclarations.
- TVA internationale : ventes à distance de biens aux particuliers de l'UE (guichet OSS) et autoliquidation des achats auprès de fournisseurs étrangers non gérées automatiquement.
