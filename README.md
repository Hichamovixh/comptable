# Compta — devis, factures, TVA et comptabilité pour SASU, SAS, SARL, EURL, EI

SaaS multi-entreprises : une entreprise gère seule devis, factures, encaissements, dépenses,
TVA et comptabilité en partie double, puis transmet un FEC à son expert-comptable (ou l'invite en lecture seule).

Stack : Next.js 16 (App Router, Server Actions, `proxy.ts`), TypeScript strict, Tailwind 4, Supabase (Postgres + RLS, Auth, Storage).

## Fonctionnalités

| Module | Ce qui est fait |
|---|---|
| Comptes | Inscription email/mot de passe, confirmation, mot de passe oublié, multi-entreprises, sélecteur d'entreprise |
| Onboarding | SIREN → pré-remplissage via l'annuaire public (raison sociale, adresse, APE), contrôle de Luhn, n° TVA intracom calculé |
| Équipe | Rôles propriétaire / admin / membre / **expert-comptable (lecture seule)**, invitations par email |
| Devis | Numérotation auto, lignes multi-taux, statuts, PDF avec « Bon pour accord », conversion en facture en 1 clic |
| Factures | Brouillon → émission (numéro continu `FA-AAAA-0001` attribué en base, chronologie contrôlée), document figé, avoirs, duplication, encaissements partiels, retards, relance email pré-rédigée |
| Mentions légales | SIREN, RCS, capital, TVA, nature de l'opération, date de prestation, échéance, pénalités, indemnité 40 € (pro), art. 293 B (franchise), option débits |
| Dépenses | Saisie HT ou TTC, catégories PCG, justificatif PDF/photo (stockage privé), payée / non payée |
| Comptabilité | Journal (VE, AC, BQ, OD, AN) généré automatiquement, balance, OD guidées (capital, compte courant, IS, TVA), **export FEC** conforme (18 colonnes, `SIRENFECAAAAMMJJ.txt`) |
| TVA | Synthèse mensuelle / trimestrielle / annuelle (CA3/CA12), exigibilité encaissements ou débits, suivi franchise |
| Pilotage | CA, charges, résultat, IS estimé (15 % / 25 %), trésorerie, à encaisser, retards, devis en attente, échéances fiscales |

Garde-fous en base (impossibles à contourner depuis le client) : RLS par appartenance à l'entreprise,
totaux recalculés en SQL, facture émise non modifiable ni supprimable, numérotation sans trou (compteur transactionnel),
encaissement ≤ reste dû, champs d'abonnement (`plan`, `essai_fin`) non modifiables par l'utilisateur.

## Installation

1. Créer un projet Supabase **région UE** (Frankfurt ou Paris).
2. SQL Editor → exécuter `supabase/migrations/0001_init.sql` (ou `supabase db push`).
3. Authentication → URL Configuration : `Site URL` = URL publique, ajouter `https://<domaine>/auth/callback` aux Redirect URLs.
4. `cp .env.example .env.local` et renseigner l'URL et la clé publishable (Project Settings → API).
5. ```bash
   npm install
   npm run dev        # http://localhost:3000
   ```

Vérifications : `npx tsc --noEmit`, `npx eslint`, `npm run build`.
Tests SQL sur un Postgres local : `psql -f supabase/tests/00_stub_supabase_local.sql`, puis la migration et `10_scenario_rls_facturation.sql` sur la base `compta_test`.

## Feuille de route pour la commercialisation

Priorité par impact (voir aussi les risques en bas) :

1. **Facture électronique** — réception obligatoire pour toutes les entreprises depuis le 1er septembre 2026,
   émission obligatoire pour les PME, TPE et micro-entreprises au 1er septembre 2027. À faire : génération Factur-X
   (PDF/A-3 + XML CII EN 16931), puis raccordement API à une plateforme agréée (PA) partenaire.
   Sans ça, l'outil n'est plus vendable aux TPE en 2027.
2. **Abonnements Stripe** (plans `solo` / `pro` / `cabinet` déjà prévus en base) + blocage en écriture à la fin d'essai.
3. **Rapprochement bancaire** : import CSV/OFX d'abord, puis agrégateur DSP2 agréé.
4. **Clôture annuelle** : bilan et compte de résultat simplifiés depuis la balance, aide à la liasse 2065/2033
   (le dépôt EDI-TDFC passe par un partenaire EDI).
5. Envoi des devis/factures par email depuis l'app (domaine d'envoi dédié, SPF/DKIM/DMARC), signature électronique des devis.
6. OCR des justificatifs, catégorisation automatique, factures récurrentes, multi-devises, export Excel.
7. Juridique : CGU/CGV, mentions légales, DPA RGPD (sous-traitant), politique de conservation (10 ans pour les pièces comptables).

### Limites actuelles (à afficher aux clients)

- TVA déductible retenue à la date de paiement (prudent) ; autoliquidation, intracom et immobilisations non gérées automatiquement.
- Un seul compte bancaire (512000) ; pas d'amortissements automatiques.
- L'outil prépare les chiffres : il ne dépose pas les déclarations.
