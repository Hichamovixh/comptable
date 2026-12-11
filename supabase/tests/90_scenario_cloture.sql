\set QUIET on
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'),('33333333-3333-3333-3333-333333333333','i@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
update entreprises set capital = 1000 where id = :'eid';
insert into ecritures_od(entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant) values (:'eid','2025-01-05','BQ','Apport capital','512000','101300',1000);
insert into clients(entreprise_id, nom) values (:'eid','ACME') returning id as cid \gset
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"Audit","quantite":10,"unite":"j","prix_unitaire_ht":500,"taux_tva":20}]') returning id as fid \gset
select numero from emettre_facture(:'fid', '2025-06-01');
insert into paiements(entreprise_id, facture_id, montant, date_paiement) values (:'eid', :'fid', 6000, '2025-07-01');
insert into depenses(entreprise_id, fournisseur, compte, montant_ht, montant_tva, date_depense, date_paiement) values (:'eid','OVH','651000',1000,200,'2025-03-01','2025-03-01') returning id as did \gset
-- clôture 2025
select cloturer_exercice(:'eid', '2025-01-01', '2025-12-31') as resultat_2025;
select cloturer_exercice(:'eid', '2025-01-01', '2025-12-31');
delete from paiements where facture_id = :'fid';
delete from depenses where id = :'did';
update depenses set montant_ht = 1 where id = :'did';
update depenses set justificatif_path = 'x/facture.pdf' where id = :'did';
select 'justificatif ajouté après clôture : OK' as r;
insert into ecritures_od(entreprise_id, date_ecriture, libelle, compte_debit, compte_credit, montant) values (:'eid','2025-12-31','OD','627000','512000',5);
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"B","quantite":1,"unite":"u","prix_unitaire_ht":100,"taux_tva":20}]') returning id as fid2 \gset
select emettre_facture(:'fid2', '2025-12-30');
select numero, date_emission from emettre_facture(:'fid2', current_date);
-- à-nouveaux au 01/01/2026
select compte_num, debit, credit from soldes_ouverture(:'eid', '2026-01-01');
select sum(debit) = sum(credit) as ouverture_equilibree from soldes_ouverture(:'eid', '2026-01-01');
-- affectation
select id as clo from clotures \gset
select affecter_resultat(:'clo', '2026-06-15', 100, 3000, 0);
select affecter_resultat(:'clo', '2025-12-31', 200, 3000, 800);
select affecter_resultat(:'clo', '2026-06-15', 200, 3000, 800);
select affecter_resultat(:'clo', '2026-06-15', 200, 3000, 800);
select compte_debit, compte_credit, montant from ecritures_od where piece_ref like 'AFF-%' order by montant;
select compte_num, debit, credit from soldes(:'eid', '2026-01-01', '2026-12-31') where compte_num in ('120000','106100','457000','110000');
select rouvrir_exercice(:'eid');
select annuler_affectation(:'clo');
select rouvrir_exercice(:'eid');
select count(*) as clotures_restantes from clotures;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select cloturer_exercice(:'eid', '2025-01-01', '2025-12-31');
