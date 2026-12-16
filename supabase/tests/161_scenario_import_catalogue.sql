\set QUIET on
-- Import CSV du catalogue (importer_articles) : clé identique à la saisie, doublons ignorés ou mis à jour,
-- taux de TVA autorisés, franchise ramenée à 0 %, transaction annulée sur erreur, isolement, lecture seule.
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
insert into auth.users values
  ('11111111-1111-1111-1111-111111111111','a@x.fr'),
  ('22222222-2222-2222-2222-222222222222','b@x.fr'),
  ('33333333-3333-3333-3333-333333333333','cabinet@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as ea \gset
insert into invitations(entreprise_id,email,role) values (:'ea','cabinet@x.fr','comptable');
select memoriser_articles(:'ea', '[{"designation":"Audit M365","quantite":1,"unite":"j","prix_unitaire_ht":650,"taux_tva":20}]');

select verifier(importer_articles(:'ea', '[
  {"ligne":2,"designation":"  audit m365 ","unite":"j","prix_unitaire_ht":700,"taux_tva":20},
  {"ligne":3,"designation":"Livre","unite":"u","prix_unitaire_ht":12.345,"taux_tva":5.5},
  {"ligne":4,"designation":"Presse","unite":"u","prix_unitaire_ht":2.5,"taux_tva":2.1},
  {"ligne":5,"designation":"LIVRE","unite":"u","prix_unitaire_ht":15,"taux_tva":5.5}
]'::jsonb) = '{"crees":2,"mis_a_jour":0,"ignores":2}'::jsonb, 'import initial');
select verifier((select prix_unitaire_ht = 650 from articles where cle = 'audit m365'), 'existant conservé');
select verifier((select prix_unitaire_ht = 12.35 and utilisations = 0 from articles where cle = 'livre'), 'prix arrondi, jamais utilisé');

select verifier(importer_articles(:'ea', '[{"designation":"Audit M365","unite":"jour","prix_unitaire_ht":720,"taux_tva":20}]'::jsonb, true)
  = '{"crees":0,"mis_a_jour":1,"ignores":0}'::jsonb, 'mise à jour');
select verifier((select prix_unitaire_ht = 720 and unite = 'jour' from articles where cle = 'audit m365'), 'prix mis à jour');

-- Erreurs : tout l'import est annulé
select importer_articles(:'ea', '[{"ligne":2,"designation":"Nouveau","prix_unitaire_ht":10,"taux_tva":20},{"ligne":3,"designation":"Logiciel","prix_unitaire_ht":99,"taux_tva":19.6}]'::jsonb);
select importer_articles(:'ea', '[{"ligne":4,"designation":"Remise","prix_unitaire_ht":-5,"taux_tva":20}]'::jsonb);
select importer_articles(:'ea', '[{"ligne":5,"designation":"Texte","prix_unitaire_ht":"10","taux_tva":20}]'::jsonb);
select importer_articles(:'ea', '[{"ligne":6,"designation":"","prix_unitaire_ht":10,"taux_tva":20}]'::jsonb);
select verifier(not exists (select 1 from articles where cle = 'nouveau'), 'rien importé après erreur');

-- Franchise en base : taux ramené à 0 %
update entreprises set regime_tva = 'franchise' where id = :'ea';
select verifier((importer_articles(:'ea', '[{"designation":"Coaching","prix_unitaire_ht":80,"taux_tva":20}]'::jsonb) ->> 'crees') = '1', 'franchise');
select verifier((select taux_tva = 0 from articles where cle = 'coaching'), 'TVA à 0 % en franchise');

-- Isolement et lecture seule
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select importer_articles(:'ea', '[{"designation":"Intrus","prix_unitaire_ht":1,"taux_tva":20}]'::jsonb);
select verifier((select count(*) from articles) = 0, 'B ne voit pas le catalogue de A');
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select verifier(accepter_invitations() = 1, 'cabinet invité');
select importer_articles(:'ea', '[{"designation":"Comptable","prix_unitaire_ht":1,"taux_tva":20}]'::jsonb);
select verifier((select count(*) from articles) = 4, 'le comptable lit le catalogue');
