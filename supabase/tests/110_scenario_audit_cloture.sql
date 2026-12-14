\set QUIET on
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into ecritures_od(entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant) values (:'eid','2025-03-01','BQ','Vente','512000','706000',1000);
select cloturer_exercice(:'eid', '2025-01-01', '2025-12-31');
select id as clo from clotures \gset
-- paramètres nuls : refusés (l'affectation était enregistrée sans écriture)
select affecter_resultat(:'clo', '2026-06-15', null, null, null);
select affecter_resultat(:'clo', '2026-06-15', 0, 0, 1000);
-- abonnement expiré : lecture seule, y compris pour annuler / rouvrir
reset role;
select maj_abonnement(:'eid', p_statut => 'annule');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select annuler_affectation(:'clo');
select rouvrir_exercice(:'eid');
select count(*) as clotures, count(affecte_le) as affectees from clotures;
