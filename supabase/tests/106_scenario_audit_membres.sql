\set QUIET on
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'),('22222222-2222-2222-2222-222222222222','m@x.fr'),('33333333-3333-3333-3333-333333333333','autre@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
select creer_entreprise('Autre','552032534') as e2 \gset
insert into invitations(entreprise_id,email,role) values (:'eid','m@x.fr','membre');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select accepter_invitations();
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
update membres set user_id = '33333333-3333-3333-3333-333333333333' where user_id = '22222222-2222-2222-2222-222222222222';
update membres set entreprise_id = :'e2' where user_id = '22222222-2222-2222-2222-222222222222';
update membres set role = 'admin' where user_id = '22222222-2222-2222-2222-222222222222' returning role;
