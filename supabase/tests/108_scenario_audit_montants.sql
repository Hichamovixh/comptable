\set QUIET on
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom) values (:'eid','ACME') returning id as cid \gset
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"A","quantite":"NaN","unite":"u","prix_unitaire_ht":100,"taux_tva":20}]');
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":"Infinity","taux_tva":20}]');
insert into devis(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":"-Infinity","taux_tva":20}]');
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"A","quantite":1.5,"unite":"u","prix_unitaire_ht":-10.01,"taux_tva":20},{"designation":"B","quantite":1,"unite":"u","prix_unitaire_ht":100,"taux_tva":20}]') returning total_ht, total_tva, total_ttc;
