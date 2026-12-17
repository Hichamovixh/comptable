\set QUIET on
-- Stockage des logos (0026, section 3) : bucket privé, dossier de l'entreprise, nom généré par le serveur,
-- dépôt et suppression par un administrateur seulement, lecture par les membres (expert-comptable compris).
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'),('22222222-2222-2222-2222-222222222222','c@x.fr'),
  ('44444444-4444-4444-4444-444444444444','autre@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
grant execute on function public.verifier(boolean, text) to authenticated;
-- Droits de stockage comme sur Supabase (le stub n'en accorde aucun)
grant usage on schema storage to authenticated, service_role;
grant select, insert, update, delete on storage.objects to authenticated, service_role;
select verifier((select not public and file_size_limit = 2097152 and allowed_mime_types = array['image/png'] from storage.buckets where id = 'logos'), 'bucket privé, PNG, 2 Mo');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select creer_entreprise('Autre SAS','732829320') as autre \gset
reset role;
insert into membres(entreprise_id, user_id, role, email) values (:'eid', '22222222-2222-2222-2222-222222222222', 'comptable', 'c@x.fr');
set role authenticated;

-- 1) Administrateur : dépôt dans son dossier, sous un nom généré
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into storage.objects(bucket_id, name) values ('logos', :'eid' || '/logo-0b1e2f3a-0000-4000-8000-000000000001.png');
-- nom libre (refus attendu)
insert into storage.objects(bucket_id, name) values ('logos', :'eid' || '/mon-logo.svg');
-- sous-dossier (refus attendu)
insert into storage.objects(bucket_id, name) values ('logos', :'eid' || '/x/logo-0b1e2f3a-0000-4000-8000-000000000002.png');
-- dossier d'une autre entreprise (refus attendu)
insert into storage.objects(bucket_id, name) values ('logos', :'autre' || '/logo-0b1e2f3a-0000-4000-8000-000000000003.png');
select verifier((select count(*) from storage.objects where bucket_id = 'logos') = 1, 'lecture de son logo');

-- 2) Expert-comptable : lecture, ni dépôt (refus attendu) ni suppression
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select verifier((select count(*) from storage.objects where bucket_id = 'logos') = 1, 'lecture par l''expert-comptable');
insert into storage.objects(bucket_id, name) values ('logos', :'eid' || '/logo-0b1e2f3a-0000-4000-8000-000000000004.png');
delete from storage.objects where bucket_id = 'logos';

-- 3) Autre entreprise : ne voit ni ne supprime le logo
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select verifier((select count(*) from storage.objects where bucket_id = 'logos') = 0, 'cloisonnement du stockage');
delete from storage.objects where bucket_id = 'logos';
reset role;
select verifier((select count(*) from storage.objects where bucket_id = 'logos') = 1, 'logo intact');

-- 4) Administrateur : suppression
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
delete from storage.objects where bucket_id = 'logos' and name = :'eid' || '/logo-0b1e2f3a-0000-4000-8000-000000000001.png';
reset role;
select verifier((select count(*) from storage.objects where bucket_id = 'logos') = 0, 'logo supprimé par l''administrateur');
-- 5) Anonyme : aucun accès (refus attendu, le stub n'accorde rien à anon)
set role anon;
select count(*) from storage.objects where bucket_id = 'logos';
reset role;
