\set QUIET on
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom) values (:'eid','ACME');
insert into factures(entreprise_id, client_id, lignes) select :'eid', id, '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":100,"taux_tva":20}]' from clients returning id as fid \gset
update factures set facturx_path='x' where id=:'fid';
select numero from emettre_facture(:'fid');
update factures set facturx_path='e/2026/FA.pdf' where id=:'fid' and facturx_path is null;
select facturx_path from factures where id=:'fid';
update factures set facturx_path='autre.pdf' where id=:'fid';
update factures set facturx_path=null where id=:'fid';
select dupliquer_facture(:'fid') is not null as dup_ok;
