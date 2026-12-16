# Mise en ligne — guide pas à pas

Durée : environ 1 heure pour l'essentiel (étapes 1 à 4). Stripe et l'envoi d'emails (étapes 5 et 6) peuvent attendre :
sans eux, l'application fonctionne (pas de paiement d'abonnement, envois via la messagerie de l'utilisateur).

> Règle d'or : la **clé secrète** Supabase (`SUPABASE_SECRET_KEY`), les clés Stripe et Resend ne vont **que** dans les
> variables d'environnement de Vercel. Jamais dans le code, jamais dans une variable qui commence par `NEXT_PUBLIC_`.

## 1. Base de données (Supabase)

1. https://supabase.com → **New project**. Région : **Paris (eu-west-3)** ou **Frankfurt (eu-central-1)**. Notez le mot de passe de la base.
2. **SQL Editor** → **New query** → collez puis exécutez, **un par un et dans l'ordre**, les fichiers de `supabase/migrations/` :
   `0001_init.sql`, `0002_facturx.sql`, … jusqu'au dernier numéro (`0019_avoirs_reste_du.sql` à ce jour). Chaque exécution doit afficher « Success ».
   En cas d'erreur, arrêtez-vous et envoyez le message.
3. **Project Settings → API Keys** : notez l'URL du projet, la clé **publishable** (`sb_publishable_…`) et la clé **secret** (`sb_secret_…`).
4. **Authentication → Sign In / Providers → Email** : laissez **Confirm email** activé.
5. **Authentication → Emails** (facultatif mais conseillé) : traduisez les modèles « Confirm signup » et « Reset password » en français.

## 2. Hébergement (Vercel)

1. https://vercel.com → **Add New → Project** → importez le dépôt GitHub `comptable`.
2. Avant de déployer, **Environment Variables** :

   | Nom | Valeur |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | URL du projet Supabase |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | clé `sb_publishable_…` |
   | `SUPABASE_SECRET_KEY` | clé `sb_secret_…` (indispensable : archivage des factures Factur-X par le serveur, tâche quotidienne, abonnements) |
   | `CRON_SECRET` | une longue chaîne aléatoire (ex. générée par un gestionnaire de mots de passe, 40 caractères) |
   | `NEXT_PUBLIC_SITE_URL` | **obligatoire** : adresse publique du site, ex. `https://<votre-app>.vercel.app` (sans `/` final) |

3. **Deploy**. Si l'adresse définitive n'est connue qu'après le premier déploiement (`https://….vercel.app`),
   renseignez alors `NEXT_PUBLIC_SITE_URL` = cette adresse et redéployez (**Deployments → … → Redeploy**) : la variable
   est intégrée à la compilation. Sans elle, l'application refuse en production de construire les liens (confirmation
   d'email, liens de partage, Stripe) et l'erreur « NEXT_PUBLIC_SITE_URL manquante » apparaît dans les logs : l'adresse
   n'est jamais déduite des en-têtes de la requête, qu'un visiteur peut falsifier.
4. **Settings → Functions → Function Region** : choisissez Paris (`cdg1`) ou Francfort (`fra1`), au plus près de la base.

## 3. Relier l'authentification au site

Supabase → **Authentication → URL Configuration** :
- **Site URL** : `https://<votre-app>.vercel.app`
- **Redirect URLs** : ajoutez `https://<votre-app>.vercel.app/auth/callback`

## 4. Premier test (avec votre propre entreprise)

1. Ouvrez le site → **Essai gratuit** → créez votre compte → cliquez le lien reçu par email.
2. Saisissez votre SIREN → **Pré-remplir** → **Créer l'entreprise**.
3. **Entreprise** : complétez IBAN, régime de TVA, exercice, mentions.
4. Créez un devis (nouveau client depuis le devis), envoyez-le-vous via **Envoyer → Copier le lien**, ouvrez le lien en navigation privée et acceptez-le.
5. Convertissez-le en facture, émettez-la, téléchargez le **Factur-X**, scannez le **QR code** avec votre application bancaire (sans valider le virement).
6. **Banque** : importez un relevé CSV ou OFX de votre banque et rapprochez quelques lignes.
7. Vérifiez **Comptabilité → Exporter le FEC** et **Bilan**.

Notez tout ce qui bloque ou surprend (capture d'écran + message) : c'est ce qui sera corrigé en priorité.

Tâche quotidienne (factures récurrentes, relances) : déjà planifiée par `vercel.json`. Pour la tester immédiatement :
`curl -H "Authorization: Bearer <CRON_SECRET>" https://<votre-app>.vercel.app/api/cron/quotidien`

## 5. Paiement des abonnements (Stripe) — quand vous ouvrez aux clients

1. https://dashboard.stripe.com → mode **Test** d'abord.
2. **Catalogue de produits** : créez « Solo » et « Pro », chacun avec un **prix récurrent mensuel** (HT). Notez les identifiants `price_…`.
3. **Développeurs → Webhooks → Ajouter un endpoint** : `https://<votre-app>.vercel.app/api/stripe/webhook`, événements
   `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`. Notez le **secret de signature** (`whsec_…`).
4. **Paramètres → Facturation → Portail client** : activez-le (changement d'offre, moyen de paiement, résiliation).
5. Vercel : ajoutez `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_SOLO`, `STRIPE_PRICE_PRO`, puis redéployez.
6. Testez un abonnement avec la carte de test `4242 4242 4242 4242`, puis passez en mode **Live** (nouvelles clés, nouveau webhook).

## 6. Envoi direct des emails (Resend) — facultatif

1. https://resend.com → **Domains → Add domain** : utilisez un **sous-domaine dédié** (ex. `mail.votredomaine.fr`), jamais le domaine principal.
2. Ajoutez chez votre registrar les enregistrements DNS indiqués (SPF, DKIM) et un DMARC (`_dmarc.mail.votredomaine.fr`,
   `v=DMARC1; p=none; rua=mailto:dmarc@votredomaine.fr` pour commencer). Attendez « Verified ».
3. Vercel : `RESEND_API_KEY` et `EMAIL_EXPEDITEUR` (ex. `Factures <factures@mail.votredomaine.fr>`), redéployez.
4. Testez « Envoyer » sur une facture vers votre propre adresse ; vérifiez qu'elle n'arrive pas en spam.

## 7. Lecture automatique des justificatifs (Claude) — facultatif

1. https://console.anthropic.com → **API Keys** → créez une clé dédiée à l'application (et une limite de dépense mensuelle dans **Limits**).
2. Vercel : ajoutez `ANTHROPIC_API_KEY` (serveur uniquement), redéployez.
3. Dépenses → déposez une photo de ticket : les champs se remplissent ; vérifiez puis enregistrez.
   Coût indicatif : de l'ordre d'un à deux centimes par justificatif (modèle Claude Opus 5.5, effort faible).

Facture électronique (plateforme agréée partenaire, webhook, variables `PA_…`) : voir [PLATEFORME-AGREE.md](PLATEFORME-AGREE.md).

## Limites d'usage

Pour contenir les abus et les coûts, chaque entreprise est plafonnée **par jour** (fuseau de Paris) : 100 emails envoyés
(envoi direct, relances, tâche quotidienne), 100 lectures automatiques de justificatifs, 200 liens de partage créés,
30 imports de relevés bancaires. La page publique d'un devis accepte au plus 10 réponses par lien et par heure.
Au-delà, l'utilisateur voit « Limite quotidienne atteinte… ». Pour ajuster un plafond (SQL Editor) :
`update public.limites_usage set par_jour = 300 where action = 'email';` (consommation du jour : table `usages`).

## En cas de problème

- **Page blanche / erreur 500** : Vercel → Deployments → votre déploiement → **Logs**, copiez le message.
- **« Variables manquantes »** / **« NEXT_PUBLIC_SITE_URL manquante »** : une variable d'environnement est absente ou mal nommée ; redéployez après correction.
- **Lien de confirmation qui ramène à la connexion** : vérifiez Site URL et Redirect URLs (étape 3).
- **Erreur lors d'une migration** : n'exécutez pas les suivantes, envoyez le message exact.
