\set QUIET on
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'),('33333333-3333-3333-3333-333333333333','i@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into depenses(entreprise_id, fournisseur, libelle, compte, montant_ht, montant_tva, date_depense, date_paiement)
values (:'eid','LDLC','MacBook Pro','218300',1500,300,'2025-04-15','2025-04-15') returning id as did \gset
select libelle, compte, valeur_ht, mise_en_service, duree_mois from immobilisations;
select id as iid from immobilisations \gset
-- dotation 2025 (calculée par l'application : 355,56)
select enregistrer_dotations(:'eid', '2025-12-31', jsonb_build_array(jsonb_build_object('immobilisation_id', :'iid', 'montant', 355.56)));
select enregistrer_dotations(:'eid', '2025-12-31', jsonb_build_array(jsonb_build_object('immobilisation_id', :'iid', 'montant', 355.56)));
select enregistrer_dotations(:'eid', '2026-12-31', jsonb_build_array(jsonb_build_object('immobilisation_id', :'iid', 'montant', 1200)));
select compte_num, debit, credit from soldes(:'eid', '2025-01-01', '2025-12-31') where compte_num in ('218300','281830','681100');
update immobilisations set duree_mois = 60 where id = :'iid';
update immobilisations set libelle = 'MacBook Pro 14' where id = :'iid';
delete from depenses where id = :'did';
-- annulation puis ré-enregistrement
select annuler_dotations(:'eid', '2025-12-31');
select count(*) as dotations_apres_annulation from dotations;
-- clôture : la dotation de 2025 n'est plus annulable
select enregistrer_dotations(:'eid', '2025-12-31', jsonb_build_array(jsonb_build_object('immobilisation_id', :'iid', 'montant', 355.56)));
select cloturer_exercice(:'eid', '2025-01-01', '2025-12-31') as resultat;
select annuler_dotations(:'eid', '2025-12-31');
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select count(*) as immos_intrus from immobilisations;
select enregistrer_dotations(:'eid', '2026-12-31', jsonb_build_array(jsonb_build_object('immobilisation_id', :'iid', 'montant', 10)));
