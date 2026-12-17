\set QUIET on
-- Audit 2 : limites d'usage contournables en multipliant les entreprises en période d'essai.
-- Avant 0023 : chaque entreprise créée (jusqu'à 20 par compte) recevait son propre quota quotidien d'emails
-- (100) et de lectures de justificatifs par l'IA (100, appels facturés), et un nouvel essai complet, même pour
-- un SIREN déjà utilisé par le même compte. Les imports CSV (2 000 lignes par appel) n'étaient pas plafonnés.
-- Après : pendant l'essai, plafond commun à toutes les entreprises en essai créées par le même compte
-- (limites_usage.par_jour_essai) ; pas de nouvel essai pour un SIREN que le compte a déjà ; imports plafonnés.
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
grant usage on schema public to service_role; grant all on all tables in schema public to service_role;
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'),('22222222-2222-2222-2222-222222222222','b@x.fr');
-- Plafonds réduits pour le test
update limites_usage set par_jour = 5 where action = 'email';
update limites_usage set par_jour_essai = 3 where action = 'email';
update limites_usage set par_jour = 2 where action = 'import_csv';

set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as e1 \gset
select creer_entreprise('Seconde','732829320') as e2 \gset
select creer_entreprise('Troisième','443061841') as e3 \gset

-- 1) Emails pendant l'essai : 3 au total pour les trois entreprises du compte (refus attendus au-delà)
select verifier(consommer_usage(:'e1', 'email') >= 0, 'email 1');
select verifier(consommer_usage(:'e2', 'email') >= 0, 'email 2');
select verifier(consommer_usage(:'e3', 'email') >= 0, 'email 3');
select consommer_usage(:'e1', 'email');
select consommer_usage(:'e3', 'email');
select verifier((select coalesce(sum(nombre), 0) from usages where action = 'email') = 3, 'refus non comptés');
-- La tâche quotidienne (clé secrète) applique le même plafond d'essai (refus attendu)
reset role;
set role service_role;
select _consommer_usage(:'e2', 'email', 1);
reset role;
-- Un autre compte a son propre plafond d'essai
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select creer_entreprise('Autre compte','542107651') as f1 \gset
select verifier(consommer_usage(:'f1', 'email') >= 0, 'autre compte : quota propre');
-- Entreprise abonnée : plafond normal (5), indépendant des entreprises en essai
reset role;
set role service_role;
select maj_abonnement(:'e1', 'cus', 'sub', 'actif', 'pro', now() + interval '1 month');
reset role;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select verifier(consommer_usage(:'e1', 'email') = 3, 'abonnée : 4e email du jour, plafond normal');
select verifier(consommer_usage(:'e1', 'email', 2) = 1, 'abonnée : jusqu''au plafond normal');
select consommer_usage(:'e1', 'email');
-- Les autres entreprises du compte restent en essai : plafond d'essai toujours atteint (e1 ne compte plus)
select verifier(consommer_usage(:'e2', 'email') >= 0, 'essai : e1 abonnée sort du décompte commun');
select consommer_usage(:'e3', 'email');

-- 2) Nouvel essai refusé pour un SIREN que le compte a déjà : l'essai de la première fiche est repris
reset role;
set compta.systeme = 'on';
update entreprises set essai_fin = current_date - 2 where id = :'e3';
set compta.systeme = 'off';
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('Troisième bis','443061841') as e4 \gset
select verifier((select essai_fin from entreprises where id = :'e4') = current_date - 2, 'essai non renouvelé pour le même SIREN');
select verifier(not abonnement_valide(:'e4'), 'nouvelle fiche en lecture seule comme la première');
-- Un autre compte qui crée une entreprise de même SIREN n'hérite de rien (aucune information divulguée)
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select creer_entreprise('Homonyme','443061841') as f2 \gset
select verifier(abonnement_valide(:'f2'), 'autre compte : essai normal');

-- 3) Imports CSV plafonnés (2 par jour ici) ; un import refusé n'est pas décompté
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select importer_clients(:'e2', '[{"nom":""}]'::jsonb);
select verifier((importer_clients(:'e2', '[{"nom":"Client 1"}]'::jsonb) ->> 'crees')::int = 1, 'import 1');
select verifier((importer_articles(:'e2', '[{"designation":"Audit","prix_unitaire_ht":100,"taux_tva":20}]'::jsonb) ->> 'crees')::int = 1, 'import 2');
select importer_clients(:'e2', '[{"nom":"Client 2"}]'::jsonb);
select verifier((select count(*) from clients where entreprise_id = :'e2') = 1, 'troisième import refusé');
