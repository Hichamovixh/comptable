\set QUIET on
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom) values (:'eid','Essai OK');
update entreprises set abonnement_statut='actif', stripe_customer_id='cus_pirate' where id=:'eid';
select abonnement_statut, stripe_customer_id from entreprises;
select maj_abonnement(:'eid', 'cus_x');
reset role;
-- essai expiré
select set_config('compta.systeme','on',false);
update entreprises set essai_fin = current_date - 1;
select set_config('compta.systeme','off',false);
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into clients(entreprise_id, nom) values (:'eid','Bloqué');
select count(*) as clients_lisibles from clients;
reset role;
set role service_role;
select maj_abonnement(:'eid', 'cus_123', 'sub_123', 'actif', 'pro', now() + interval '1 month');
reset role;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into clients(entreprise_id, nom) values (:'eid','Abonné OK');
select plan, abonnement_statut, stripe_customer_id from entreprises;
