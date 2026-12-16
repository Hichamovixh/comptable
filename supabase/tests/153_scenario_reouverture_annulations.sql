\set QUIET on
-- Réouverture d'exercice, annulation de l'affectation et des dotations (0021, section 4)
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'),('22222222-2222-2222-2222-222222222222','m@x.fr'),('44444444-4444-4444-4444-444444444444','c@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
reset role;
insert into membres(entreprise_id, user_id, role, email) values (:'eid','22222222-2222-2222-2222-222222222222','membre','m@x.fr'),
  (:'eid','44444444-4444-4444-4444-444444444444','comptable','c@x.fr');
set role authenticated;
insert into clients(entreprise_id, nom) values (:'eid','ACME') returning id as cid \gset
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"Audit","quantite":10,"unite":"j","prix_unitaire_ht":500,"taux_tva":20}]') returning id as fid \gset
select numero from emettre_facture(:'fid', '2024-06-01') \gset
-- immobilisations : serveur acheté en 2024, ordinateur en 2025
insert into depenses(entreprise_id, fournisseur, libelle, compte, montant_ht, montant_tva, date_depense, date_paiement)
values (:'eid','Dell','Serveur','218300',3600,720,'2024-01-01','2024-01-01');
insert into depenses(entreprise_id, fournisseur, libelle, compte, montant_ht, montant_tva, date_depense, date_paiement)
values (:'eid','LDLC','Portable','218300',1800,360,'2025-07-01','2025-07-01') returning id as dpo \gset
select id as serveur from immobilisations where libelle like 'Dell%' \gset
select id as portable from immobilisations where libelle like 'LDLC%' \gset
select enregistrer_dotations(:'eid', '2024-12-31', jsonb_build_array(jsonb_build_object('immobilisation_id', :'serveur', 'montant', 1200)));
select enregistrer_dotations(:'eid', '2025-12-31', jsonb_build_array(jsonb_build_object('immobilisation_id', :'serveur', 'montant', 1200), jsonb_build_object('immobilisation_id', :'portable', 'montant', 300)));
-- 1) dotations de 2024 non annulables tant que celles de 2025 existent (refus attendu)
select annuler_dotations(:'eid', '2024-12-31');
-- 2) aucune dotation sur 2023 (refus attendu)
select annuler_dotations(:'eid', '2023-12-31');
-- 3) IS de 2025 comptabilisé : dotations ni annulables ni ajoutables après l'IS (2 refus attendus)
insert into ecritures_od(entreprise_id, date_ecriture, libelle, compte_debit, compte_credit, montant, piece_ref)
values (:'eid','2025-12-31','IS 2025','695000','444000',100,'IS-2025') returning id as is25 \gset
select annuler_dotations(:'eid', '2025-12-31');
insert into ecritures_od(entreprise_id, date_ecriture, libelle, compte_debit, compte_credit, montant, piece_ref)
values (:'eid','2026-12-31','IS 2026','695000','444000',50,'IS-2026') returning id as is26 \gset
select enregistrer_dotations(:'eid', '2026-12-31', jsonb_build_array(jsonb_build_object('immobilisation_id', :'portable', 'montant', 10)));
delete from ecritures_od where id = :'is26';
select verifier((select count(*) from dotations where exercice_fin = '2026-12-31') = 0, 'aucune dotation après IS');
select verifier((select count(*) from dotations where exercice_fin = '2025-12-31') = 2, 'dotations 2025 intactes');
-- ... IS supprimé : annulation puis ré-enregistrement possibles
delete from ecritures_od where id = :'is25';
select annuler_dotations(:'eid', '2025-12-31');
select verifier((select count(*) from dotations where exercice_fin = '2025-12-31') = 0, 'dotations 2025 annulées');
select verifier(not exists (select 1 from ecritures_od where piece_ref = 'AMO-2025'), 'écritures AMO-2025 supprimées');
select enregistrer_dotations(:'eid', '2025-12-31', jsonb_build_array(jsonb_build_object('immobilisation_id', :'serveur', 'montant', 1200), jsonb_build_object('immobilisation_id', :'portable', 'montant', 300))) as n \gset
select verifier(:n = 2, 'dotations 2025 ré-enregistrées');
-- 4) écritures système protégées : pièces réservées, dotation non supprimable au journal (3 refus attendus)
insert into ecritures_od(entreprise_id, date_ecriture, libelle, compte_debit, compte_credit, montant, piece_ref) values (:'eid','2026-02-01','Faux','120000','457000',10,'AFF-2025');
insert into ecritures_od(entreprise_id, date_ecriture, libelle, compte_debit, compte_credit, montant, piece_ref) values (:'eid','2026-02-01','Faux','681100','281830',10,'AMO-2026');
delete from ecritures_od where piece_ref = 'AMO-2025';
-- 5) clôtures 2024 et 2025 ; un membre (non administrateur) ne rouvre pas (refus attendu), le comptable n'annule rien (refus attendu)
select cloturer_exercice(:'eid', '2024-01-01', '2024-12-31') as r2024 \gset
select cloturer_exercice(:'eid', '2025-01-01', '2025-12-31') as r2025 \gset
select verifier(:r2024 = 5000 - 1200 and :r2025 = -1500, 'résultats clôturés');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select rouvrir_exercice(:'eid');
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select annuler_dotations(:'eid', '2025-12-31');
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
-- 6) affectation 2024 datée de 2025 (exercice clos : refus attendu) ; rouvrir 2025, affecter, reclôturer
select id as c24 from clotures where fin = '2024-12-31' \gset
select affecter_resultat(:'c24', '2025-06-30', 190, 3610, 0);
select rouvrir_exercice(:'eid');
select verifier((select max(fin) from clotures) = '2024-12-31', 'seul 2025 rouvert');
select affecter_resultat(:'c24', '2025-06-30', 190, 3610, 0);
-- 7) l'affectation ne se supprime pas au journal (2 refus attendus)
delete from ecritures_od where piece_ref = 'AFF-2024';
update ecritures_od set montant = 1 where piece_ref = 'AFF-2024';
-- 8) dividendes versés : annulation de l'affectation refusée (refus attendu), puis possible une fois le versement supprimé
insert into ecritures_od(entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant) values (:'eid','2025-07-15','BQ','Paiement de dividendes','457000','512000',3610) returning id as verse \gset
select annuler_affectation(:'c24');
delete from ecritures_od where id = :'verse';
-- une OD de l'utilisateur sans rapport n'est pas effacée par l'annulation
insert into ecritures_od(entreprise_id, date_ecriture, libelle, compte_debit, compte_credit, montant, piece_ref) values (:'eid','2025-08-01','Frais','627000','512000',5,'AFF') returning id as autre \gset
select annuler_affectation(:'c24');
select verifier(not exists (select 1 from ecritures_od where piece_ref like 'AFF-%'), 'écritures d''affectation supprimées');
select verifier(exists (select 1 from ecritures_od where id = :'autre'), 'OD utilisateur conservée');
select verifier((select affecte_le is null from clotures where id = :'c24'), 'clôture non affectée');
-- 9) réouverture de 2024 : opérations de nouveau modifiables, nouvelle clôture avec le nouveau résultat
select rouvrir_exercice(:'eid');
select verifier(not exists (select 1 from clotures), 'aucune clôture');
select annuler_dotations(:'eid', '2025-12-31');
select annuler_dotations(:'eid', '2024-12-31');
update depenses set montant_ht = 1700 where id = :'dpo';
select cloturer_exercice(:'eid', '2024-01-01', '2024-12-31') as r2024b \gset
select verifier(:r2024b = 5000, 'résultat 2024 sans dotation');
-- dotations de 2024 sur exercice clos : refus attendu
select enregistrer_dotations(:'eid', '2024-12-31', jsonb_build_array(jsonb_build_object('immobilisation_id', :'serveur', 'montant', 1200)));
reset role;
