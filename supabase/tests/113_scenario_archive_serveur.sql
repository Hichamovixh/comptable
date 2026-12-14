\set QUIET on
-- Archive Factur-X : déposée et enregistrée par le serveur seulement (0017, section 1)
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'),('22222222-2222-2222-2222-222222222222','c@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
-- Droits de stockage comme sur Supabase (le stub n'en accorde aucun)
grant usage on schema storage to authenticated, service_role;
grant select, insert, update, delete on storage.objects to authenticated, service_role;
grant usage on schema public to service_role; grant all on all tables in schema public to service_role;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom) values (:'eid','ACME') returning id as cid \gset
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":100,"taux_tva":20}]') returning id as fid \gset
reset role;
insert into membres(entreprise_id, user_id, role, email) values (:'eid', '22222222-2222-2222-2222-222222222222', 'comptable', 'c@x.fr');
set role authenticated;
-- 1) Un membre ne dépose plus de fichier dans le bucket des archives (refus RLS attendu) ...
insert into storage.objects(bucket_id, name) values ('factures', :'eid' || '/2026/FA-2026-0001.pdf');
-- ... mais dépose toujours ses justificatifs (témoin)
insert into storage.objects(bucket_id, name) values ('justificatifs', :'eid' || '/2026/ticket.pdf');
select numero from emettre_facture(:'fid');
-- 2) ni n'écrit le chemin d'archive d'une facture émise (refus attendu)
update factures set facturx_path = :'eid' || '/2026/FA-2026-0001.pdf' where id = :'fid' and facturx_path is null;
-- 3) ni n'appelle la fonction interne (refus attendu)
select _enregistrer_archive_facturx(:'fid', :'eid' || '/2026/FA-2026-0001.pdf');
reset role;
select verifier((select facturx_path is null from factures where id = :'fid'), 'chemin écrit par un utilisateur');
-- 4) Serveur (service_role) : dépôt puis enregistrement unique
set role service_role;
insert into storage.objects(bucket_id, name) values ('factures', :'eid' || '/2026/FA-2026-0001.pdf');
-- chemin hors du dossier de l'entreprise (refus attendu)
select _enregistrer_archive_facturx(:'fid', '00000000-0000-0000-0000-000000000000/2026/FA-2026-0001.pdf');
select verifier(_enregistrer_archive_facturx(:'fid', :'eid' || '/2026/FA-2026-0001.pdf') = :'eid' || '/2026/FA-2026-0001.pdf', 'enregistrement');
-- appel concurrent : le premier chemin est conservé
select verifier(_enregistrer_archive_facturx(:'fid', :'eid' || '/2026/FA-2026-0001-b.pdf') = :'eid' || '/2026/FA-2026-0001.pdf', 'chemin conservé');
-- même le serveur ne remplace pas une archive (refus attendu)
update factures set facturx_path = 'autre.pdf' where id = :'fid';
reset role;
-- brouillon : pas d'archive (refus attendu)
set role authenticated;
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"B","quantite":1,"unite":"u","prix_unitaire_ht":50,"taux_tva":20}]') returning id as bid \gset
reset role; set role service_role;
select _enregistrer_archive_facturx(:'bid', :'eid' || '/2026/brouillon.pdf');
reset role;
-- 5) Lecture : l'expert-comptable (lecture seule) voit le chemin et le fichier archivé
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select verifier((select facturx_path from factures where id = :'fid') = :'eid' || '/2026/FA-2026-0001.pdf', 'chemin lisible par le comptable');
select verifier((select count(*) from storage.objects where bucket_id = 'factures') = 1, 'archive lisible par le comptable');
-- ... sans pouvoir déposer (refus attendu)
insert into storage.objects(bucket_id, name) values ('factures', :'eid' || '/2026/FA-2026-0002.pdf');
