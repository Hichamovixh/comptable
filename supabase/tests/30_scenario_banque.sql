\set QUIET on
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'),('33333333-3333-3333-3333-333333333333','intrus@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom) values (:'eid','ACME');
insert into factures(entreprise_id, client_id, lignes) select :'eid', id, '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":1000,"taux_tva":20}]' from clients returning id as fid \gset
select numero from emettre_facture(:'fid');
insert into depenses(entreprise_id, fournisseur, compte, montant_ht, montant_tva) values (:'eid','OVH','651000',10,2) returning id as did \gset
insert into operations_bancaires(entreprise_id, date_operation, libelle, montant, empreinte) values
 (:'eid', current_date, 'VIR ACME FA-2026-0001', 1200, 'h1'),
 (:'eid', current_date, 'PRLV OVH', -12, 'h2'),
 (:'eid', current_date, 'CB AMAZON', -36, 'h3'),
 (:'eid', current_date, 'VIR APPORT', 1000, 'h4');
insert into operations_bancaires(entreprise_id, date_operation, libelle, montant, empreinte) values (:'eid', current_date, 'VIR ACME DOUBLON', 1200, 'h1') on conflict do nothing;
select count(*) as nb_ops from operations_bancaires;
select id as o1 from operations_bancaires where empreinte='h1' \gset
select id as o2 from operations_bancaires where empreinte='h2' \gset
select id as o3 from operations_bancaires where empreinte='h3' \gset
select id as o4 from operations_bancaires where empreinte='h4' \gset
select rapprocher_facture(:'o2', :'fid');
select rapprocher_facture(:'o1', :'fid') is not null as encaisse;
select rapprocher_facture(:'o1', :'fid');
select rapprocher_depense(:'o2', :'did') is not null as dep_payee;
select creer_depense_depuis_operation(:'o3', 'Amazon', '606300', 20) is not null as dep_creee;
select creer_od_depuis_operation(:'o4', '101300', 'Apport capital') is not null as od;
select montant_ht, montant_tva from depenses where fournisseur='Amazon';
select compte_num, debit, credit from soldes(:'eid', '2000-01-01', '2100-01-01') where compte_num in ('512000','411000','401000');
delete from operations_bancaires where id=:'o4';
select annuler_rapprochement(:'o1');
select count(*) as paiements_restants from paiements;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select count(*) as vu_intrus from operations_bancaires;
select annuler_rapprochement(:'o2');
