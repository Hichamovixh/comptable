\set QUIET on
-- Déclarations : CA12 avec acomptes, exercice clôturé, franchise, saisies fiscales (réintégrations,
-- paramètres) mémorisées par exercice, cloisonnement entre entreprises et expert-comptable en lecture seule.
insert into auth.users values ('11111111-1111-1111-1111-111111111111','p@x.fr'),('44444444-4444-4444-4444-444444444444','c@x.fr'),
  ('55555555-5555-5555-5555-555555555555','autre@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
update entreprises set tva_sur_debits = true where id = :'eid';
insert into invitations(entreprise_id,email,role) values (:'eid','c@x.fr','comptable');
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select verifier(accepter_invitations() = 1, 'expert-comptable rattaché');
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

-- 2025 (réel simplifié, option débits) : 2 000 de TVA collectée, 300 déductibles, acomptes versés 600
insert into clients(entreprise_id, nom) values (:'eid','ACME') returning id as cid \gset
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"Audit","quantite":10,"unite":"j","prix_unitaire_ht":1000,"taux_tva":20}]') returning id as fid \gset
select numero from emettre_facture(:'fid', '2025-06-01') \gset
insert into depenses(entreprise_id, fournisseur, compte, montant_ht, montant_tva, date_depense, date_paiement) values (:'eid','OVH','626000',1500,300,'2025-03-01','2025-03-01');
insert into ecritures_od(entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant) values
  (:'eid','2025-07-24','BQ','Acompte TVA juillet','445710','512000',330),(:'eid','2025-12-24','BQ','Acompte TVA décembre','445710','512000',270);
select verifier((select sum(tva) from donnees_tva(:'eid','2025-01-01','2025-12-31') where sens = 'collectee') = 2000, 'option débits : TVA à l''émission');
select liquider_tva(:'eid', 'CA12', '2025-01-01', '2025-12-31', 600, '{}') as dca12 \gset
select verifier((select tva_nette from declarations_tva where id = :'dca12') = 1700, 'CA12 : TVA nette avant acomptes');
select verifier((select acomptes from declarations_tva where id = :'dca12') = 600, 'CA12 : acomptes mémorisés');
select verifier((select sum(credit - debit) from ecritures where entreprise_id = :'eid' and compte_num = '445710') = 1100, 'solde à payer au crédit du 445710 (1700 - 600)');
-- acomptes négatifs, formulaire inconnu (2 refus attendus)
select liquider_tva(:'eid', 'CA12', '2024-01-01', '2024-12-31', -1, '{}');
select liquider_tva(:'eid', 'CA4', '2024-01-01', '2024-12-31', 0, '{}');

-- Exercice 2025 clôturé : l'annulation de la CA12 est refusée par le verrouillage de clôture (1 refus attendu)
select cloturer_exercice(:'eid', '2025-01-01', '2025-12-31');
select annuler_liquidation_tva(:'dca12');
select verifier((select count(*) from declarations_tva) = 1, 'déclaration conservée après refus');

-- Saisies fiscales de l'exercice 2025
insert into declarations_ajustements(entreprise_id, exercice_fin, sens, nature, libelle, montant) values
  (:'eid','2025-12-31','reintegration','amendes','Pénalité de retard URSSAF',150),
  (:'eid','2025-12-31','deduction','autre_deduction','Produit non imposable',50);
insert into declarations_parametres(entreprise_id, formulaire, fin, valeurs) values
  (:'eid','LIASSE','2025-12-31','{"taux_reduit": true, "deficits_anterieurs": 1200}');
-- montants nuls / nature invalide / valeurs non objet / doublon de paramètres (4 refus attendus)
insert into declarations_ajustements(entreprise_id, exercice_fin, sens, nature, libelle, montant) values (:'eid','2025-12-31','reintegration','amendes','Zéro',0);
insert into declarations_ajustements(entreprise_id, exercice_fin, sens, nature, libelle, montant) values (:'eid','2025-12-31','reintegration','Amendes; drop','X',10);
insert into declarations_parametres(entreprise_id, formulaire, fin, valeurs) values (:'eid','CA12','2025-12-31','[1,2]');
insert into declarations_parametres(entreprise_id, formulaire, fin, valeurs) values (:'eid','LIASSE','2025-12-31','{}');
update declarations_parametres set valeurs = '{"taux_reduit": false, "deficits_anterieurs": 1200}' where entreprise_id = :'eid';
select verifier((select valeurs->>'taux_reduit' from declarations_parametres where entreprise_id = :'eid') = 'false', 'paramètres modifiables');

-- Expert-comptable : lit tout, n'écrit rien (1 refus attendu ; mise à jour et suppression silencieuses)
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select verifier((select count(*) from declarations_ajustements) = 2, 'expert-comptable : réintégrations lisibles');
select verifier((select count(*) from declarations_parametres) = 1, 'expert-comptable : paramètres lisibles');
insert into declarations_ajustements(entreprise_id, exercice_fin, sens, nature, libelle, montant) values (:'eid','2025-12-31','deduction','autre_deduction','Pirate',999);
update declarations_ajustements set montant = 1 where entreprise_id = :'eid';
delete from declarations_parametres where entreprise_id = :'eid';
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select verifier((select sum(montant) from declarations_ajustements where entreprise_id = :'eid') = 200, 'montants intacts après tentative du comptable');
select verifier((select count(*) from declarations_parametres where entreprise_id = :'eid') = 1, 'paramètres intacts');

-- Autre entreprise (franchise) : cloisonnement et refus de liquidation (2 refus attendus)
set request.jwt.claim.sub = '55555555-5555-5555-5555-555555555555';
select creer_entreprise('Autre','732829320') as autre \gset
update entreprises set regime_tva = 'franchise' where id = :'autre';
select verifier((select count(*) from declarations_ajustements) = 0, 'cloisonnement : réintégrations invisibles');
select verifier((select count(*) from declarations_tva) = 0, 'cloisonnement : déclarations invisibles');
select verifier((select count(*) from donnees_tva(:'eid','2025-01-01','2025-12-31')) = 0, 'cloisonnement : données TVA vides (RLS)');
insert into declarations_ajustements(entreprise_id, exercice_fin, sens, nature, libelle, montant) values (:'eid','2025-12-31','deduction','autre_deduction','Intrus',10);
select liquider_tva(:'autre', 'CA12', '2025-01-01', '2025-12-31', 0, '{}');
select verifier((select count(*) from declarations_ajustements where entreprise_id = :'autre') = 0, 'aucune saisie');
select 'scénario saisies fiscales terminé' as fin;
