\set QUIET on
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'),('33333333-3333-3333-3333-333333333333','i@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom) values (:'eid','ACME') returning id as cid \gset
select memoriser_articles(:'eid', '[{"designation":"Audit M365","quantite":2,"unite":"j","prix_unitaire_ht":650,"taux_tva":20},{"designation":"Remise","quantite":1,"unite":"","prix_unitaire_ht":-50,"taux_tva":20}]');
select memoriser_articles(:'eid', '[{"designation":"  audit m365 ","quantite":1,"unite":"j","prix_unitaire_ht":700,"taux_tva":20}]');
select designation, prix_unitaire_ht, utilisations from articles;
insert into devis(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"Devis ligne","quantite":1,"unite":"u","prix_unitaire_ht":10,"taux_tva":20}]');
select dernieres_lignes_client(:'cid')->0->>'designation' as reprise_devis;
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"Facture ligne","quantite":1,"unite":"u","prix_unitaire_ht":10,"taux_tva":20}]');
select dernieres_lignes_client(:'cid')->0->>'designation' as reprise_facture;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select count(*) as articles_intrus from articles;
select memoriser_articles(:'eid', '[{"designation":"pirate","quantite":1,"unite":"","prix_unitaire_ht":1,"taux_tva":20}]') as ecrits_intrus;
select dernieres_lignes_client(:'cid') as reprise_intrus;
