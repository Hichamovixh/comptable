\set QUIET on
-- Limites d'usage par entreprise / action / jour (0017, section 2)
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'),('22222222-2222-2222-2222-222222222222','c@x.fr'),('33333333-3333-3333-3333-333333333333','b@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
grant usage on schema public to service_role; grant all on all tables in schema public to service_role;
update limites_usage set par_jour = 2 where action = 'email';
update limites_usage set par_jour = 1 where action = 'partage';
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom) values (:'eid','ACME') returning id as cid \gset
insert into devis(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"A","quantite":1,"unite":"j","prix_unitaire_ht":100,"taux_tva":20}]') returning id as d1 \gset
insert into devis(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"B","quantite":1,"unite":"j","prix_unitaire_ht":100,"taux_tva":20}]') returning id as d2 \gset
reset role;
insert into membres(entreprise_id, user_id, role, email) values (:'eid', '22222222-2222-2222-2222-222222222222', 'comptable', 'c@x.fr');
set role authenticated;
-- 1) plafond quotidien : 2 emails, le 3e est refusé sans être compté (refus attendu)
select verifier(consommer_usage(:'eid', 'email') = 1, '1er email');
select verifier(consommer_usage(:'eid', 'email') = 0, '2e email');
select consommer_usage(:'eid', 'email');
select verifier((select nombre from usages where entreprise_id = :'eid' and action = 'email') = 2, 'compteur');
-- consommation groupée au-delà du plafond, quantité ou action invalides (refus attendus)
select consommer_usage(:'eid', 'lecture_justificatif', 101);
select consommer_usage(:'eid', 'lecture_justificatif', 0);
select consommer_usage(:'eid', 'inconnue');
-- 2) le compteur n'est pas modifiable directement (insertion refusée, mise à jour sans effet)
insert into usages(entreprise_id, action, jour, nombre) values (:'eid', 'import_bancaire', current_date, 0);
update usages set nombre = 0 where entreprise_id = :'eid';
select verifier((select nombre from usages where entreprise_id = :'eid' and action = 'email') = 2, 'compteur remis à zéro');
-- ni contourné par la fonction interne (refus attendu)
select _consommer_usage(:'eid', 'email', 1);
-- 3) liens de partage : 1 création par jour ; retrouver un lien existant ne compte pas
select creer_partage('devis', :'d1') is not null as lien1;
select creer_partage('devis', :'d1') is not null as meme_lien;
select creer_partage('devis', :'d2');
insert into partages(entreprise_id, type, document_id, jeton) values (:'eid', 'devis', :'d2', 'jetonjetonjetonjetonjetonjetonjeton1');
-- 4) expert-comptable (lecture seule) : pas de consommation (refus attendu), mais lecture du compteur
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select consommer_usage(:'eid', 'import_bancaire');
select verifier((select count(*) from usages where entreprise_id = :'eid') = 2, 'compteurs lisibles par le comptable');
-- 5) autre compte : ni consommation pour l'entreprise (refus attendu), ni lecture
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select consommer_usage(:'eid', 'import_bancaire');
select verifier((select count(*) from usages) = 0, 'compteurs d''une autre entreprise visibles');
reset role;
-- 6) serveur (tâche quotidienne) : même plafond (refus attendu pour les emails)
set role service_role;
select verifier(_consommer_usage(:'eid', 'import_bancaire', 1) = 29, 'import par le serveur');
select _consommer_usage(:'eid', 'email', 1);
reset role;
-- 7) anonyme : aucun accès (refus attendus)
set role anon;
select consommer_usage(:'eid', 'email');
select * from usages;
