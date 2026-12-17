\set QUIET on
-- E-reporting : qualification des achats auprès de fournisseurs étrangers (0024, section 2)
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'),('22222222-2222-2222-2222-222222222222','c@x.fr'),
  ('33333333-3333-3333-3333-333333333333','b@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
grant usage on schema public to anon;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into depenses(entreprise_id, date_depense, fournisseur, compte, montant_ht, montant_tva) values (:'eid', '2026-11-05', 'Cloud GmbH', '651000', 100, 0) returning id as did \gset
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select creer_entreprise('Autre SAS','732829320') as eid2 \gset
insert into depenses(entreprise_id, date_depense, fournisseur, compte, montant_ht, montant_tva) values (:'eid2', '2026-11-05', 'US Inc', '651000', 50, 0) returning id as did2 \gset
reset role;
insert into membres(entreprise_id, user_id, role, email) values (:'eid', '22222222-2222-2222-2222-222222222222', 'comptable', 'c@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
-- 1) Qualification par un membre en écriture
insert into ereporting_achats_etrangers(depense_id, entreprise_id, origine, pays, fournisseur_tva) values (:'did', :'eid', 'ue', 'DE', 'DE123456789');
-- pays France ou mal formé, origine inconnue (refus attendus)
insert into ereporting_achats_etrangers(depense_id, entreprise_id, origine, pays) values (:'did', :'eid', 'ue', 'FR');
insert into ereporting_achats_etrangers(depense_id, entreprise_id, origine, pays) values (:'did', :'eid', 'ue', 'de');
insert into ereporting_achats_etrangers(depense_id, entreprise_id, origine, pays) values (:'did', :'eid', 'monde', 'US');
-- dépense d'une autre entreprise rattachée à la sienne (refus attendu)
insert into ereporting_achats_etrangers(depense_id, entreprise_id, origine, pays) values (:'did2', :'eid', 'hors_ue', 'US');
-- changement d'entreprise (refus attendu)
update ereporting_achats_etrangers set entreprise_id = :'eid2' where depense_id = :'did';
update ereporting_achats_etrangers set origine = 'hors_ue', pays = 'CH' where depense_id = :'did';
select verifier((select origine = 'hors_ue' and pays = 'CH' from ereporting_achats_etrangers where depense_id = :'did'), 'modification');
-- 2) Expert-comptable : lecture seule
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select verifier((select count(*) from ereporting_achats_etrangers) = 1, 'comptable : lecture');
delete from ereporting_achats_etrangers where depense_id = :'did';
select verifier((select count(*) from ereporting_achats_etrangers) = 1, 'comptable : suppression sans effet');
-- 3) Autre entreprise : isolement, pas d'écriture chez l'autre (refus attendu)
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select verifier((select count(*) from ereporting_achats_etrangers) = 0, 'isolement');
insert into ereporting_achats_etrangers(depense_id, entreprise_id, origine, pays) values (:'did', :'eid', 'ue', 'DE');
-- 4) Suppression de la dépense : qualification supprimée avec elle
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
delete from depenses where id = :'did';
select verifier((select count(*) from ereporting_achats_etrangers) = 0, 'cascade');
reset role;
set role anon;
select count(*) from ereporting_achats_etrangers;
