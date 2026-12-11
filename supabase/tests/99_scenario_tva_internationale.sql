\set QUIET on
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom, pays, regime_tva) values (:'eid','Brussels Consulting','Belgique','ue_services') returning id as cid \gset
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"Audit","quantite":1,"unite":"j","prix_unitaire_ht":700,"taux_tva":0}]') returning id as f1 \gset
select emettre_facture(:'f1');
update clients set tva_intra = 'BE0123456749' where id = :'cid';
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"Audit","quantite":1,"unite":"j","prix_unitaire_ht":700,"taux_tva":20}]') returning id as f2 \gset
select emettre_facture(:'f2');
select numero, total_tva, client_snapshot->>'regime_tva' as regime_fige from emettre_facture(:'f1');
-- le régime reste figé dans la facture même si le client change ensuite
update clients set regime_tva = 'france' where id = :'cid';
select client_snapshot->>'regime_tva' as regime_apres_modif from factures where id = :'f1';
