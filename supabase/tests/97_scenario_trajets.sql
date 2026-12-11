\set QUIET on
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'),('33333333-3333-3333-3333-333333333333','i@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into vehicules(entreprise_id, nom, puissance_cv, proprietaire) values (:'eid','Clio',5,'Hicham Djama') returning id as vid \gset
insert into trajets(entreprise_id, vehicule_id, date_trajet, motif, km) values
 (:'eid', :'vid', '2026-11-03', 'Client ACME — audit', 120), (:'eid', :'vid', '2026-11-17', 'Client Beta', 80.5);
select enregistrer_note_ik(:'vid', '2026-11-01', '2026-11-30', 999, 127.52, 'IK novembre 2026');
select enregistrer_note_ik(:'vid', '2026-11-01', '2026-11-30', 200.5, 127.52, 'IK novembre 2026') as dep \gset
select fournisseur, compte, montant_ht, montant_tva, date_paiement is null as a_payer from depenses;
select count(*) as trajets_rembourses from trajets where note_depense_id is not null;
update trajets set km = 10 where motif like 'Client ACME%';
delete from trajets where motif like 'Client Beta';
select enregistrer_note_ik(:'vid', '2026-11-01', '2026-11-30', 0, 10, 'IK novembre 2026');
-- suppression de la note : les trajets redeviennent remboursables
delete from depenses where id = :'dep';
select count(*) as trajets_liberes from trajets where note_depense_id is null;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select count(*) as trajets_intrus from trajets;
select enregistrer_note_ik(:'vid', '2026-11-01', '2026-11-30', 200.5, 127.52, 'pirate');
