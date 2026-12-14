\set QUIET on
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
-- trou dans la numérotation des factures : refusé
select prochain_numero(:'eid', 'facture', 2026);
insert into clients(entreprise_id, nom) values (:'eid','ACME') returning id as cid, code \gset
insert into devis(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":1,"taux_tva":20}]') returning numero;
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":1,"taux_tva":20}]') returning id as fid \gset
select right(numero, 4) as premier_numero from emettre_facture(:'fid');
