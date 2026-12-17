\set QUIET on
-- Audit 2 : invitation « membre » faite pendant l'essai, acceptée après le passage à l'offre Solo.
-- Avant 0023 : accepter_invitations() échouait en bloc (exception de limite_offre), l'erreur était ignorée par
-- l'application : l'invitation restait en attente sans explication ET les autres invitations de la même personne
-- (ici l'accès expert-comptable d'une autre entreprise) n'étaient pas acceptées non plus.
-- Après : chaque invitation est traitée séparément ; celle que l'offre bloque reste en attente, marquée avec le motif
-- (visible de l'administrateur et de la personne invitée), et est acceptée dès le passage à l'offre Pro.
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
insert into auth.users values
  ('11111111-1111-1111-1111-111111111111','a@x.fr'),
  ('22222222-2222-2222-2222-222222222222','b@x.fr'),
  ('33333333-3333-3333-3333-333333333333','m@x.fr'),
  ('44444444-4444-4444-4444-444444444444','autre@x.fr');

set role authenticated;
-- A (essai) invite m@x.fr comme membre ; B invite la même personne comme expert-comptable
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as ea \gset
insert into invitations(entreprise_id,email,role) values (:'ea','m@x.fr','membre');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select creer_entreprise('Bêta Studio','732829320') as eb \gset
insert into invitations(entreprise_id,email,role) values (:'eb','M@X.FR','comptable');

-- Fin de l'essai : A souscrit l'offre Solo
reset role;
set role service_role;
select maj_abonnement(:'ea', 'cus', 'sub', 'actif', 'solo', now() + interval '1 month');
reset role;

-- La personne invitée se connecte : l'accès à B est ouvert malgré le blocage de A
set role authenticated;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select verifier(accepter_invitations() = 1, 'invitation expert-comptable de B acceptée malgré le blocage de A');
select verifier((select array_agg(entreprise_id::text || ':' || role) from membres where user_id = auth.uid()) = array[:'eb' || ':comptable'],
  'rattachée à B seulement');
-- Elle voit l'invitation en attente et pourquoi (sans être membre de A)
select verifier((select count(*) = 1 and bool_and(raison_sociale = 'HD Conseil' and role = 'membre' and bloquee_le is not null
                         and motif_blocage like 'Offre Solo%')
                 from mes_invitations_en_attente()), 'invitation bloquée expliquée à la personne invitée');
-- Un second essai ne change rien (pas d'erreur, toujours en attente)
select verifier(accepter_invitations() = 0, 'nouvel essai sans effet');

-- L'administrateur de A voit le blocage dans Équipe
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select verifier((select bloquee_le is not null and motif_blocage like 'Offre Solo%' from invitations where entreprise_id = :'ea'),
  'blocage visible de l''administrateur');
-- Une autre personne ne voit pas les invitations des autres
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select verifier((select count(*) from mes_invitations_en_attente()) = 0, 'invitations des autres invisibles');
reset role;
set role anon;
select * from mes_invitations_en_attente();
reset role;

-- A passe à l'offre Pro : l'invitation est acceptée à la connexion suivante
set role service_role;
select maj_abonnement(:'ea', null, null, null, 'pro', null);
reset role;
set role authenticated;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select verifier(accepter_invitations() = 1, 'invitation acceptée après le passage à Pro');
select verifier((select role from membres where entreprise_id = :'ea' and user_id = auth.uid()) = 'membre', 'membre de A');
select verifier((select count(*) from mes_invitations_en_attente()) = 0, 'plus rien en attente');

-- Le marquage du blocage ne permet pas de contourner la limite : en Solo, modifier une invitation (rôle) reste contrôlé
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
reset role;
set role service_role;
select maj_abonnement(:'eb', 'cus2', 'sub2', 'actif', 'solo', now() + interval '1 month');
reset role;
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
insert into invitations(entreprise_id,email,role) values (:'eb','autre@x.fr','comptable');
update invitations set role = 'membre' where entreprise_id = :'eb' and email = 'autre@x.fr';
select verifier((select role from invitations where entreprise_id = :'eb' and email = 'autre@x.fr') = 'comptable', 'rôle inchangé');
