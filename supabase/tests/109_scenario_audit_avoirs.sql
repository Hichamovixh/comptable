\set QUIET on
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom) values (:'eid','ACME') returning id as cid \gset
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":1000,"taux_tva":20}]') returning id as fid \gset
select numero from emettre_facture(:'fid');
-- avoir partiel (400 HT) puis avoir du solde (600 HT) : autorisés
select creer_avoir(:'fid') as a1 \gset
update factures set lignes = '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":400,"taux_tva":20}]' where id = :'a1';
select numero from emettre_facture(:'a1');
select creer_avoir(:'fid') as a2 \gset
-- avoir total (1 000 HT) alors que 400 HT sont déjà crédités : refusé à l'émission
select numero from emettre_facture(:'a2');
update factures set lignes = '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":600,"taux_tva":20}]' where id = :'a2';
select numero from emettre_facture(:'a2');
-- facture entièrement créditée : plus d'avoir
select creer_avoir(:'fid');
-- avoir d'un avoir : refusé
insert into factures(entreprise_id, client_id, type, facture_origine_id, lignes) values (:'eid', :'cid', 'avoir', :'a1', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":1,"taux_tva":20}]');
select sum(case when type = 'avoir' then -total_ttc else total_ttc end) as solde_ttc from factures where statut = 'emise';
