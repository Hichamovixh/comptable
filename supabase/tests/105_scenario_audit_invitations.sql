\set QUIET on
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
-- compte créé avec l'adresse invitée, email non confirmé
insert into auth.users(id, email, email_confirmed_at) values ('22222222-2222-2222-2222-222222222222','compta@x.fr', null);
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into invitations(entreprise_id,email,role) values (:'eid','compta@x.fr','comptable');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select verifier(accepter_invitations() = 0, 'invitation acceptée sans email confirmé');
select verifier((select count(*) = 0 from entreprises), 'accès sans email confirmé');
reset role;
update auth.users set email_confirmed_at = now() where id = '22222222-2222-2222-2222-222222222222';
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select verifier(accepter_invitations() = 1, 'invitation après confirmation');
insert into clients(entreprise_id, nom) values (:'eid','Lecture seule');
