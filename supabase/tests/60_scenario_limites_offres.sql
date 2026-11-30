\set QUIET on
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'),('22222222-2222-2222-2222-222222222222','b@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into invitations(entreprise_id,email,role) values (:'eid','essai@x.fr','membre');
select 'essai: invitation membre OK' as r;
delete from invitations;
reset role;
set role service_role;
select maj_abonnement(:'eid', 'cus', 'sub', 'actif', 'solo', now() + interval '1 month');
reset role;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select places_restantes(:'eid') as places_solo;
insert into invitations(entreprise_id,email,role) values (:'eid','b@x.fr','membre');
insert into invitations(entreprise_id,email,role) values (:'eid','b@x.fr','comptable');
select 'solo: comptable OK' as r;
reset role;
set role service_role;
select maj_abonnement(:'eid', null, null, null, 'pro', null);
reset role;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into invitations(entreprise_id,email,role) values (:'eid','c@x.fr','admin');
select 'pro: invitation admin OK' as r, places_restantes(:'eid') as places_pro;
