# Mise en ligne — guide pas à pas

Ce guide part de zéro : aucun compte Supabase ni Vercel n'est supposé. Suivez les étapes **dans l'ordre**, sans en
sauter : chaque étape se termine par une vérification.

| Étape | Durée | Obligatoire ? |
|---|---|---|
| 1. Base de données (Supabase) | 20 min | oui |
| 2. Hébergement (Vercel) | 15 min | oui |
| 3. Relier l'authentification au site | 5 min | oui |
| 4. Domaine personnalisé | 15 min (+ propagation DNS) | conseillé |
| 5. Vérification finale (`npm run verifier:prod`) | 5 min | oui |
| 6. Premier test complet | 20 min | oui |
| 7. Options : Stripe, Resend, Anthropic | 15 min chacune | non |
| 8. Sauvegardes et retour arrière | 10 min | oui, avant d'ouvrir aux clients |

> **Règle d'or** : les clés **secrètes** (`SUPABASE_SECRET_KEY`, `CRON_SECRET`, clés Stripe, Resend, Anthropic) ne vont
> **que** dans les variables d'environnement de Vercel. Jamais dans le code, jamais dans un fichier envoyé sur GitHub,
> jamais dans une variable dont le nom commence par `NEXT_PUBLIC_` (ces variables-là sont visibles par tous les visiteurs).

Gardez un fichier texte ouvert (dans votre gestionnaire de mots de passe de préférence) pour noter au fur et à mesure :
URL Supabase, clé publishable, clé secret, mot de passe de la base, `CRON_SECRET`, adresse du site.

---

## 1. Base de données (Supabase)

Supabase héberge la base PostgreSQL, les comptes utilisateurs (authentification) et les fichiers (justificatifs, factures archivées).

### 1.1 Créer le projet

1. Allez sur https://supabase.com → **Start your project** → connectez-vous avec GitHub (le plus simple).
2. Une **organisation** est proposée : gardez-la (plan *Free* pour tester, *Pro* pour la production : sauvegardes quotidiennes
   et pas de mise en veille après une semaine d'inactivité).
3. **New project** :
   - **Name** : `compta` (libre) ;
   - **Database Password** : cliquez **Generate a password**, puis **copiez-le dans votre fichier** (il ne sera plus affiché) ;
   - **Region** : **Europe — Paris (eu-west-3)** ou **Frankfurt (eu-central-1)**. *Obligatoire* : les données comptables
     de vos clients doivent rester dans l'Union européenne (RGPD). La région ne se change plus ensuite.
4. **Create new project**, puis attendez 1 à 2 minutes (« Setting up project »).

### 1.2 Appliquer les migrations (créer les tables)

Les fichiers `supabase/migrations/0001_init.sql` à `0028_version_schema.sql` (et les suivants s'il y en a) créent toute la base.
Ils doivent être exécutés **une seule fois, un par un, dans l'ordre des numéros**. Deux méthodes, au choix.

**Méthode A — dans le navigateur (aucun outil à installer)**

1. Dans Supabase, menu de gauche → **SQL Editor** → **New query** (bouton `+`).
2. Sur GitHub, ouvrez `supabase/migrations/0001_init.sql` → bouton **Copy raw file** (icône copier en haut à droite du fichier).
3. Collez dans l'éditeur SQL → **Run** (ou Ctrl+Entrée). Résultat attendu en bas : **Success. No rows returned**.
4. Videz l'éditeur (Ctrl+A, Suppr) et recommencez avec `0002_facturx.sql`, puis `0003_banque.sql`… jusqu'au **dernier numéro**.
5. Au moindre message rouge : **arrêtez-vous** (n'exécutez pas les suivantes) et voyez la section [Dépannage](#dépannage).

**Méthode B — en ligne de commande (plus rapide, recommandée pour les mises à jour)**

```bash
npm install                                     # dépendances du projet (une fois)
npx supabase login                              # ouvre le navigateur pour autoriser la CLI
npx supabase link --project-ref <ref-du-projet> # <ref> : Project Settings → General → Reference ID
                                                # le mot de passe de la base est demandé (étape 1.1)
npx supabase db push                            # applique, dans l'ordre, les migrations pas encore appliquées
```

`db push` mémorise les migrations déjà passées : relancez-le après chaque mise à jour du code qui ajoute une migration.
Ne mélangez pas les deux méthodes sur un même projet (la méthode A n'inscrit pas les migrations dans l'historique de la CLI).

**Vérification** : SQL Editor → `select public.version_schema();` doit afficher **22** (ou le numéro de la dernière migration).

### 1.3 Récupérer les clés

**Project Settings** (roue dentée en bas à gauche) → **API Keys** :

| Ce que vous voyez | Où il ira | Secret ? |
|---|---|---|
| **Project URL** (`https://xxxx.supabase.co`, aussi dans **Data API**) | `NEXT_PUBLIC_SUPABASE_URL` | non |
| **Publishable key** (`sb_publishable_…`) | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | non : publique par conception, la sécurité repose sur les règles d'accès (RLS) de la base |
| **Secret key** (`sb_secret_…`, bouton **Reveal**) | `SUPABASE_SECRET_KEY` | **OUI** : elle contourne toutes les règles d'accès |

Si seul l'onglet « Legacy API keys » existe : `anon` = clé publishable, `service_role` = clé secrète.

### 1.4 Réglages de l'authentification

1. **Authentication → Sign In / Providers → Email** : laissez **Enable Email provider** et **Confirm email** activés
   (chaque inscrit confirme son adresse ; indispensable pour les invitations de l'expert-comptable).
2. **Authentication → URL Configuration** : à remplir à l'étape 3, une fois l'adresse du site connue.
3. **Authentication → Emails → SMTP Settings** — *fortement recommandé avant d'ouvrir au public* : le serveur d'emails
   intégré de Supabase est limité à quelques emails par heure et sert aux tests. Activez **Custom SMTP** avec le SMTP de
   Resend (étape 7.2) : hôte `smtp.resend.com`, port `465`, utilisateur `resend`, mot de passe = la clé API Resend,
   expéditeur `Compta <no-reply@mail.votredomaine.fr>`.
4. **Authentication → Emails → Templates** (facultatif) : traduisez « Confirm signup », « Reset password » et « Invite user »
   en français.

---

## 2. Hébergement (Vercel)

Vercel compile et héberge l'application Next.js, et lance la tâche quotidienne (factures récurrentes, relances).

### 2.1 Importer le dépôt

1. https://vercel.com → **Sign Up** → **Continue with GitHub**.
2. **Add New… → Project** → dans la liste, **Import** à côté de `Hichamovixh/comptable`
   (s'il n'apparaît pas : **Adjust GitHub App Permissions** → autorisez ce dépôt).
3. **Framework Preset** : *Next.js* (détecté automatiquement). Ne changez ni *Root Directory*, ni les commandes de build.
4. **Ne cliquez pas encore sur Deploy** : ouvrez d'abord **Environment Variables**.

### 2.2 Variables d'environnement

Pour chaque ligne : **Key** = le nom, **Value** = la valeur, puis **Add**. Par défaut, une variable s'applique aux trois
environnements (*Production*, *Preview*, *Development*) : c'est ce qu'on veut, sauf indication contraire.

| Nom | Valeur | Remarque |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL (étape 1.3) | |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` | |
| `SUPABASE_SECRET_KEY` | `sb_secret_…` | archivage Factur-X, tâche quotidienne, abonnements |
| `CRON_SECRET` | 40 caractères aléatoires | générez-le : `openssl rand -hex 20`, ou avec votre gestionnaire de mots de passe |
| `NEXT_PUBLIC_SITE_URL` | adresse publique, **sans `/` final** | mettez provisoirement `https://comptable.vercel.app`, corrigé à l'étape 2.3 |

*Preview* (une adresse de test par branche) : si vous voulez que les déploiements de test n'écrivent pas dans la base
de production, créez un second projet Supabase « compta-test » et donnez ses valeurs aux variables en ne cochant que
*Preview* (bouton **…** de la variable → **Edit**). Sinon, laissez tel quel.

### 2.3 Premier déploiement puis adresse définitive

1. **Deploy**. La compilation prend 2 à 3 minutes ; « Congratulations! » s'affiche.
2. **Continue to Dashboard** : l'adresse du site est affichée sous **Domains** (ex. `https://comptable-abc.vercel.app`).
3. Si elle diffère de la valeur provisoire : **Settings → Environment Variables** → `NEXT_PUBLIC_SITE_URL` → **Edit** →
   collez l'adresse exacte (`https://…`, sans `/` final) → **Save**.
4. **Deployments** → sur le dernier déploiement, **⋯ → Redeploy** → **Redeploy**. *Obligatoire* : les variables
   `NEXT_PUBLIC_…` sont intégrées au moment de la compilation ; sans redéploiement, l'ancienne valeur reste.
5. **Settings → Functions → Function Region** : choisissez **Paris (cdg1)** si votre base est à Paris, **Frankfurt (fra1)**
   si elle est à Francfort, puis redéployez.

> Sans `NEXT_PUBLIC_SITE_URL`, l'application refuse en production de construire les liens (confirmation d'email,
> liens de partage, Stripe) : l'adresse n'est jamais déduite de la requête, qu'un visiteur pourrait falsifier.

### 2.4 Tâche quotidienne (cron)

Rien à faire : `vercel.json` la planifie chaque jour à 5 h 17 UTC sur `/api/cron/quotidien`, et Vercel lui envoie
automatiquement `CRON_SECRET`. Vérification : **Settings → Cron Jobs** doit lister `/api/cron/quotidien`.
Pour la lancer tout de suite :

```bash
curl -H "Authorization: Bearer <CRON_SECRET>" https://<votre-site>/api/cron/quotidien
```

Réponse attendue : un JSON avec le nombre de factures générées et de relances envoyées (`401` = secret incorrect).

---

## 3. Relier l'authentification au site

Supabase → **Authentication → URL Configuration** :

1. **Site URL** : l'adresse du site, ex. `https://comptable-abc.vercel.app` → **Save changes**.
2. **Redirect URLs** → **Add URL** : `https://comptable-abc.vercel.app/auth/callback` → **Save URLs**.
   (Avec un domaine personnalisé, ajoutez aussi `https://app.votredomaine.fr/auth/callback`.)

**Vérification** : ouvrez le site → **Essai gratuit** → inscrivez-vous → le lien reçu par email doit vous ramener **connecté**
sur le site (et non sur `localhost` ni sur la page de connexion).

---

## 4. Domaine personnalisé (conseillé)

1. Vercel → **Settings → Domains** → **Add** → `app.votredomaine.fr` → **Add**.
2. Vercel affiche l'enregistrement DNS à créer chez votre registrar (OVH, Gandi, Ionos…) : en général un **CNAME**
   `app` → `cname.vercel-dns.com`. Créez-le dans la zone DNS de votre domaine.
3. Attendez « Valid Configuration » (quelques minutes à quelques heures). Le certificat HTTPS est automatique.
4. Mettez à jour **les trois** endroits, puis redéployez :
   - Vercel : `NEXT_PUBLIC_SITE_URL` = `https://app.votredomaine.fr` → **Redeploy** ;
   - Supabase : **Site URL** = `https://app.votredomaine.fr` et **Redirect URLs** + `https://app.votredomaine.fr/auth/callback` ;
   - Stripe (si activé) : adresse du webhook (étape 7.1).
5. Dans **Domains**, faites rediriger l'adresse `….vercel.app` vers le domaine personnalisé (bouton **Edit → Redirect to**).

---

## 5. Vérification finale

Depuis votre poste (Node.js 20 ou plus, dépôt cloné, `npm install` fait) :

```bash
npm run verifier:prod -- https://app.votredomaine.fr
```

Le script contrôle, sans aucun secret :

- `/api/sante` : base joignable, **version du schéma** = celle attendue par le code (toutes les migrations appliquées),
  variables obligatoires présentes (oui / non, jamais leur valeur) ;
- en-têtes de sécurité : HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, politique de sécurité
  du contenu (CSP) avec `frame-ancestors`, absence de `X-Powered-By` ;
- redirection `http://` → `https://` ;
- `robots.txt` (routes techniques non indexées, plan du site en https) ;
- page de connexion affichée et pages privées redirigées vers la connexion.

Chaque ligne affiche ✓ ou ✗ ; le code de sortie vaut 1 s'il reste un ✗. Vous pouvez aussi ouvrir directement
`https://<votre-site>/api/sante` dans le navigateur : `"statut": "ok"` attendu. Cette adresse peut servir de sonde à un
service de surveillance (UptimeRobot, Better Stack…) : elle répond 200 si tout va bien, 503 sinon.

Relancez cette vérification **après chaque mise à jour**.

---

## 6. Premier test complet (avec votre propre entreprise)

1. **Essai gratuit** → créez votre compte → cliquez le lien reçu par email.
2. Saisissez votre SIREN → **Pré-remplir** → **Créer l'entreprise**.
3. Le **tableau de bord** affiche l'assistant « Pour bien démarrer » : suivez-le. Chaque étape se coche d'elle-même
   quand elle est faite (mentions légales, IBAN, clients, première facture, banque, expert-comptable…).
4. **Clients → Importer un fichier CSV** : importez l'export de votre ancien logiciel (modèle téléchargeable sur la page).
   Idem pour **Catalogue → Importer un fichier CSV**.
5. Si votre société existait avant : **Bilan & clôture → Reprise N-1** et importez la balance de clôture fournie par votre
   expert-comptable (elle doit être équilibrée).
6. Créez un devis, envoyez-le-vous via **Envoyer → Copier le lien**, ouvrez le lien en navigation privée et acceptez-le.
7. Convertissez-le en facture, émettez-la, téléchargez le **Factur-X**, scannez le **QR code** avec votre application bancaire
   (sans valider le virement).
8. **Banque** : importez un relevé CSV ou OFX et rapprochez quelques lignes.
9. **Comptabilité → Exporter le FEC** et **Bilan**.

Notez tout ce qui bloque ou surprend (capture d'écran + message).

---

## 7. Options (facultatives)

Après chaque ajout de variable dans Vercel : **Deployments → ⋯ → Redeploy**.

### 7.1 Paiement des abonnements (Stripe) — quand vous ouvrez aux clients

1. https://dashboard.stripe.com → restez en mode **Test** (interrupteur en haut à droite).
2. **Catalogue de produits → Ajouter un produit** : « Solo » puis « Pro », chacun avec un **prix récurrent mensuel** (HT).
   Notez les identifiants `price_…`.
3. **Développeurs → Webhooks → Ajouter une destination** : URL `https://<votre-site>/api/stripe/webhook`, événements
   `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`. Notez le **secret de signature** (`whsec_…`).
4. **Paramètres → Facturation → Portail client** : activez-le (changement d'offre, moyen de paiement, résiliation).
5. **Développeurs → Clés API** : copiez la **clé secrète** (`sk_test_…`).
6. Vercel : `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_SOLO`, `STRIPE_PRICE_PRO` → redéployez.
7. Testez un abonnement avec la carte `4242 4242 4242 4242` (date future, CVC quelconque), puis passez en mode **Live** :
   nouvelles clés, nouveaux prix, nouveau webhook, à remplacer dans Vercel.

### 7.2 Envoi direct des emails (Resend)

1. https://resend.com → **Domains → Add Domain** : utilisez un **sous-domaine dédié** (ex. `mail.votredomaine.fr`), jamais le
   domaine principal (une mauvaise réputation d'envoi n'atteindra pas vos emails personnels).
2. Chez votre registrar, créez les enregistrements affichés par Resend :
   - **SPF** : enregistrement `TXT` (ou `MX` + `TXT` sur `send.mail…`) autorisant Resend à envoyer ;
   - **DKIM** : enregistrement(s) `TXT` `resend._domainkey.mail…` (signature des emails) ;
   - **DMARC** : à ajouter vous-même, `TXT` sur `_dmarc.mail.votredomaine.fr`, valeur
     `v=DMARC1; p=none; rua=mailto:dmarc@votredomaine.fr` pour commencer, puis `p=quarantine` après quelques semaines sans anomalie.
3. Attendez « Verified ». **API Keys → Create API Key** (droit *Sending access*).
4. Vercel : `RESEND_API_KEY` et `EMAIL_EXPEDITEUR` (ex. `Factures <factures@mail.votredomaine.fr>`) → redéployez.
5. Testez « Envoyer » sur une facture vers votre propre adresse ; vérifiez qu'elle n'arrive pas en spam.
6. Profitez-en pour régler le SMTP de Supabase (étape 1.4, point 3) avec cette même clé.

### 7.3 Lecture automatique des justificatifs (Anthropic)

1. https://console.anthropic.com → **API Keys** → créez une clé dédiée, et fixez une limite de dépense mensuelle (**Limits**).
2. Vercel : `ANTHROPIC_API_KEY` → redéployez.
3. **Dépenses** → déposez une photo de ticket : les champs se remplissent ; vérifiez puis enregistrez.
   Coût indicatif : un à deux centimes par justificatif.

`/api/sante` indique pour chaque module (`stripe`, `emails`, `lecture_justificatifs`) s'il est configuré.

---

## 8. Sauvegardes, mises à jour et retour arrière

### Sauvegardes

- **Plan Pro Supabase** : sauvegarde automatique quotidienne, conservée 7 jours (**Database → Backups**), restauration en
  un clic. Option *Point in Time Recovery* pour revenir à la minute près.
- **Plan Free** : aucune sauvegarde automatique. Faites au minimum une sauvegarde hebdomadaire :
  ```bash
  npx supabase db dump --linked -f sauvegarde-$(date +%F).sql          # schéma
  npx supabase db dump --linked --data-only -f donnees-$(date +%F).sql # données
  ```
  et rangez les fichiers hors de votre poste (stockage chiffré).
- Les **fichiers** (justificatifs, Factur-X archivés) sont dans Supabase Storage : **Storage** → téléchargez les buckets,
  ou incluez-les dans votre procédure de sauvegarde.
- Les factures Factur-X archivées sont la preuve légale : ne supprimez jamais un projet Supabase sans export complet.

### Mettre à jour l'application

1. Les nouvelles versions arrivent sur la branche principale de GitHub ; Vercel redéploie automatiquement.
2. **Si la mise à jour contient une nouvelle migration** (`supabase/migrations/00NN_….sql`) : appliquez-la **avant** que le
   nouveau code serve (méthode B : `npx supabase db push` ; méthode A : exécutez le nouveau fichier dans le SQL Editor).
   `/api/sante` signale « Migrations en retard » tant que ce n'est pas fait.
3. Relancez `npm run verifier:prod -- https://<votre-site>`.

### Retour arrière

- **Code** : Vercel → **Deployments** → choisissez le dernier déploiement qui fonctionnait → **⋯ → Promote to Production**
  (ou **Instant Rollback**). Effet immédiat, aucune donnée touchée.
- **Base** : les migrations n'ont pas de script d'annulation automatique. Avant une migration importante, faites une
  sauvegarde (ci-dessus). En cas de problème : **Database → Backups → Restore** (plan Pro) ou réimport du dump. Un code
  ancien fonctionne en général avec une base plus récente (`/api/sante` le signale alors comme « Base plus récente que le code »).

---

Facture électronique (plateforme agréée partenaire, webhook, variables `PA_…`) : voir [PLATEFORME-AGREE.md](PLATEFORME-AGREE.md).

## Limites d'usage

Pour contenir les abus et les coûts, chaque entreprise est plafonnée **par jour** (fuseau de Paris) : 100 emails envoyés
(envoi direct, relances, tâche quotidienne), 100 lectures automatiques de justificatifs, 200 liens de partage créés,
30 imports de relevés bancaires. La page publique d'un devis accepte au plus 10 réponses par lien et par heure.
Les imports CSV (clients, catalogue, balance) sont limités à 1 Mo et 2 000 lignes par fichier.
Pour ajuster un plafond (SQL Editor) : `update public.limites_usage set par_jour = 300 where action = 'email';`
(consommation du jour : table `usages`).

---

## Dépannage

| Symptôme | Cause probable | Solution |
|---|---|---|
| Migration : `relation "…" already exists` | migration déjà exécutée (double clic, ou mélange méthodes A/B) | passez à la suivante ; avec la CLI : `npx supabase migration repair --status applied <numéro>` |
| Migration : `relation "…" does not exist` / `function … does not exist` | une migration précédente a été sautée | reprenez à la première non exécutée, dans l'ordre |
| Migration : `permission denied` | requête exécutée hors du SQL Editor du projet | exécutez-la dans **SQL Editor** (rôle `postgres`) |
| `/api/sante` : « fonction version_schema() absente » | migrations arrêtées avant `0022_onboarding.sql` (la version attendue est celle de la dernière migration, 28 à ce jour) | appliquez les migrations restantes (étape 1.2) |
| `/api/sante` : « Migrations en retard » | mise à jour du code sans la nouvelle migration | appliquez-la (étape 8) |
| `/api/sante` : « clé refusée » | clé publishable fausse ou d'un autre projet | recopiez-la (étape 1.3), puis **Redeploy** |
| `/api/sante` : « serveur Supabase injoignable » | URL fausse, ou projet Free mis en pause après 7 jours d'inactivité | vérifiez l'URL ; Supabase → **Restore project** |
| `/api/sante` : « Variable d'environnement manquante » | variable absente, mal nommée, ou ajoutée sans redéploiement | corrigez dans Vercel puis **Redeploy** |
| Page blanche / erreur 500 | variable manquante, migration manquante | Vercel → **Deployments** → déploiement → **Logs** ; puis `/api/sante` |
| « NEXT_PUBLIC_SITE_URL manquante » dans les logs | variable absente au moment de la compilation | ajoutez-la, puis **Redeploy** (étape 2.3) |
| Le lien de confirmation ramène à la connexion ou à `localhost` | Site URL / Redirect URLs incorrects | étape 3 ; l'adresse doit correspondre exactement (https, sans `/` final) |
| L'email de confirmation n'arrive pas | limite du serveur d'emails de test de Supabase, ou spam | SMTP personnalisé (étape 1.4) ; vérifiez les indésirables |
| « Action impossible : accès en lecture seule ou abonnement inactif » | essai terminé, ou compte expert-comptable | **Abonnement** ; l'expert-comptable n'a que la lecture |
| Factur-X téléchargé mais « sans archive » | `SUPABASE_SECRET_KEY` absente | ajoutez-la, redéployez |
| Tâche quotidienne : `401` | `CRON_SECRET` différent entre Vercel et l'appel | même valeur partout ; Vercel l'envoie seul au cron planifié |
| Paiement Stripe : abonnement non activé | webhook mal configuré | Stripe → Webhooks → l'endpoint doit afficher des réponses 200 ; vérifiez `STRIPE_WEBHOOK_SECRET` |
| Import CSV : caractères bizarres (Ã©) | fichier mal enregistré | l'encodage est détecté automatiquement (UTF-8, Windows-1252) ; dans Excel, « Enregistrer sous → CSV UTF-8 » |
| Reprise de balance refusée : « déséquilibrée » | balance incomplète ou montants arrondis | demandez la balance de clôture complète (classes 1 à 7) ; l'écart affiché aide à trouver la ligne |
| Reprise refusée : « Des opérations sont déjà enregistrées avant le … » | la date choisie est postérieure à vos premières saisies | datez la reprise du 1er jour de votre premier exercice dans l'application |
| `verifier:prod` : ✗ HSTS ou CSP | déploiement d'une ancienne version, ou proxy/CDN qui retire les en-têtes | redéployez la dernière version ; vérifiez la configuration du CDN |

En cas de blocage : copiez le message exact (logs Vercel, réponse de `/api/sante`, sortie de `npm run verifier:prod`).
