\set QUIET on
-- Rôles membre et administrateur, limite de places de l'offre Solo
insert into auth.users values ('11111111-1111-1111-1111-111111111111','p@x.fr'),('22222222-2222-2222-2222-222222222222','m@x.fr'),
  ('33333333-3333-3333-3333-333333333333','adm@x.fr'),('44444444-4444-4444-4444-444444444444','c@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into invitations(entreprise_id,email,role) values (:'eid','m@x.fr','membre'),(:'eid','adm@x.fr','admin');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select verifier(accepter_invitations() = 1, 'membre rattaché');
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select verifier(accepter_invitations() = 1, 'administrateur rattaché');
-- Membre : facture, encaissement, dépense
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
insert into clients(entreprise_id, nom) values (:'eid','ACME') returning id as cid \gset
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":100,"taux_tva":20}]') returning id as fid \gset
select numero from emettre_facture(:'fid') \gset
insert into paiements(entreprise_id, facture_id, montant) values (:'eid', :'fid', 120);
insert into depenses(entreprise_id, fournisseur, compte, montant_ht, montant_tva) values (:'eid','OVH','651000',10,2);
-- ... mais ni invitation, ni réglages, ni rôle, ni retrait, ni clôture (refus attendus ; RLS silencieuse vérifiée)
insert into invitations(entreprise_id,email,role) values (:'eid','x@x.fr','membre');
update entreprises set raison_sociale = 'Piratée', relances_auto = true where id = :'eid';
update membres set role = 'admin' where user_id = '22222222-2222-2222-2222-222222222222';
delete from membres where user_id = '33333333-3333-3333-3333-333333333333';
select cloturer_exercice(:'eid', '2025-01-01', '2025-12-31');
select verifier((select raison_sociale = 'HD Conseil' and not relances_auto from entreprises where id = :'eid'), 'réglages modifiés par un membre');
select verifier((select role from membres where user_id = '22222222-2222-2222-2222-222222222222') = 'membre', 'rôle modifié par un membre');
select verifier((select count(*) from membres where entreprise_id = :'eid') = 3, 'membre retiré par un membre');
select verifier((select count(*) from invitations) = 0, 'invitations visibles par un membre');
-- Administrateur : invite, règle, clôture ; ne touche pas au propriétaire (2 refus silencieux vérifiés) ni ne se fait propriétaire (refus attendu)
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
insert into invitations(entreprise_id,email,role) values (:'eid','c@x.fr','comptable');
update entreprises set relances_auto = true where id = :'eid';
delete from membres where user_id = '11111111-1111-1111-1111-111111111111';
update membres set role = 'membre' where user_id = '11111111-1111-1111-1111-111111111111';
update membres set role = 'proprietaire' where user_id = '22222222-2222-2222-2222-222222222222';
select verifier((select relances_auto from entreprises where id = :'eid'), 'réglage par l''administrateur');
select verifier((select role from membres where user_id = '11111111-1111-1111-1111-111111111111') = 'proprietaire', 'propriétaire modifié');
select cloturer_exercice(:'eid', '2025-01-01', '2025-12-31') as r \gset
select rouvrir_exercice(:'eid');
-- Offre Solo (hors essai) : un seul utilisateur, expert-comptable illimité
reset role;
select maj_abonnement(:'eid', null, null, 'actif', 'solo', null);
insert into auth.users values ('55555555-5555-5555-5555-555555555555','solo@x.fr');
set role authenticated;
set request.jwt.claim.sub = '55555555-5555-5555-5555-555555555555';
select creer_entreprise('Solo SASU','552032534') as solo \gset
reset role;
select maj_abonnement(:'solo', null, null, 'actif', 'solo', null);
set role authenticated;
select verifier(places_restantes(:'solo') = 0, 'aucune place en Solo');
-- membre et administrateur refusés (2 refus attendus), expert-comptable accepté
insert into invitations(entreprise_id,email,role) values (:'solo','m2@x.fr','membre');
insert into invitations(entreprise_id,email,role) values (:'solo','a2@x.fr','admin');
insert into invitations(entreprise_id,email,role) values (:'solo','c@x.fr','comptable');
-- l'expert-comptable rattaché ne peut pas être promu membre (refus attendu)
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select verifier(accepter_invitations() = 2, 'comptable rattaché aux deux entreprises');
set request.jwt.claim.sub = '55555555-5555-5555-5555-555555555555';
update membres set role = 'membre' where entreprise_id = :'solo' and user_id = '44444444-4444-4444-4444-444444444444';
-- Entreprise passée en Solo avec 3 utilisateurs : aucune nouvelle place (refus attendu), existants conservés
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into invitations(entreprise_id,email,role) values (:'eid','m3@x.fr','membre');
select verifier((select count(*) from membres where entreprise_id = :'eid') = 4, 'membres existants conservés');
reset role;
