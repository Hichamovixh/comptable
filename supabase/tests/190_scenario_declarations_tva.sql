\set QUIET on
-- Déclarations de TVA : données détaillées (régimes clients), liquidation en OD, crédit reporté,
-- verrouillage de la période déclarée, annulation réservée aux administrateurs, expert-comptable en lecture.
insert into auth.users values ('11111111-1111-1111-1111-111111111111','p@x.fr'),('22222222-2222-2222-2222-222222222222','m@x.fr'),
  ('44444444-4444-4444-4444-444444444444','c@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
update entreprises set regime_tva = 'reel_normal' where id = :'eid';
insert into invitations(entreprise_id,email,role) values (:'eid','m@x.fr','membre'),(:'eid','c@x.fr','comptable');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select verifier(accepter_invitations() = 1, 'membre rattaché');
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select verifier(accepter_invitations() = 1, 'expert-comptable rattaché');
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

insert into clients(entreprise_id, nom) values (:'eid','ACME') returning id as cfr \gset
insert into clients(entreprise_id, nom, pays, regime_tva, tva_intra) values (:'eid','Brussels Consulting','Belgique','ue_services','BE0123456749') returning id as cue \gset
insert into clients(entreprise_id, nom, pays, regime_tva) values (:'eid','NY Corp','États-Unis','hors_ue') returning id as cex \gset
-- Mars 2026 : facture France 20 % + 10 %, prestation UE, export de biens
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cfr', '[{"designation":"Audit","quantite":1,"unite":"j","prix_unitaire_ht":1000,"taux_tva":20},{"designation":"Repas","quantite":1,"unite":"u","prix_unitaire_ht":100,"taux_tva":10}]') returning id as f1 \gset
select numero from emettre_facture(:'f1', '2026-03-02') \gset
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cue', '[{"designation":"Conseil","quantite":1,"unite":"j","prix_unitaire_ht":700,"taux_tva":0}]') returning id as f2 \gset
select numero from emettre_facture(:'f2', '2026-03-03') \gset
insert into factures(entreprise_id, client_id, nature, lignes) values (:'eid', :'cex', 'biens', '[{"designation":"Machine","quantite":1,"unite":"u","prix_unitaire_ht":5000,"taux_tva":0}]') returning id as f3 \gset
select numero from emettre_facture(:'f3', '2026-03-04') \gset
-- encaissement de la moitié de la facture France en mars (TVA sur encaissements)
insert into paiements(entreprise_id, facture_id, montant, date_paiement) values (:'eid', :'f1', 655, '2026-03-20');
-- dépenses payées en mars : un service et un ordinateur (immobilisation)
insert into depenses(entreprise_id, fournisseur, compte, montant_ht, montant_tva, date_depense, date_paiement) values (:'eid','OVH','626000',100,20,'2026-03-05','2026-03-05');
insert into depenses(entreprise_id, fournisseur, compte, montant_ht, montant_tva, date_depense, date_paiement) values (:'eid','Apple','218300',2000,400,'2026-03-10','2026-03-10');

-- Données détaillées
select verifier((select sum(tva) from donnees_tva(:'eid','2026-03-01','2026-03-31') where sens = 'collectee') = 105, 'TVA collectée encaissée (moitié de 210)');
select verifier((select base_ht from donnees_tva(:'eid','2026-03-01','2026-03-31') where sens = 'collectee' and regime = 'france' and taux = 20) = 500, 'base 20 % au prorata de l''encaissement');
select verifier((select base_ht from donnees_tva(:'eid','2026-03-01','2026-03-31') where regime = 'ue_services') = 700, 'prestation UE à la date d''émission');
select verifier((select base_ht from donnees_tva(:'eid','2026-03-01','2026-03-31') where regime = 'hors_ue' and nature = 'biens') = 5000, 'export de biens');
select verifier((select tva from donnees_tva(:'eid','2026-03-01','2026-03-31') where sens = 'deductible' and compte = '218300') = 400, 'TVA sur immobilisation isolée par compte');
select verifier((select sum(tva) from donnees_tva(:'eid','2026-03-01','2026-03-31') where sens = 'deductible') = 420, 'TVA déductible totale');
select verifier((select debit from mouvements_comptes(:'eid','2026-03-01','2026-03-31') where compte_num = '445660' and journal_code = 'AC') = 420, 'mouvements par journal');

-- Liquidation de mars : crédit de 315 (105 - 420)
select liquider_tva(:'eid', 'CA3', '2026-03-01', '2026-03-31', 0, '{"16":105}') as d_mars \gset
select verifier((select credit_a_reporter from declarations_tva where id = :'d_mars') = 315, 'crédit de TVA reporté');
select verifier((select tva_nette from declarations_tva where id = :'d_mars') = 0, 'pas de TVA nette due');
select verifier((select count(*) from ecritures_od where piece_ref = 'TVA-CA3-202603') = 2, 'OD de liquidation (imputation + excédent)');
select verifier((select sum(debit - credit) from ecritures where entreprise_id = :'eid' and compte_num = '445670') = 315, '445670 débiteur du crédit');
-- même période : refusée ; période non terminée : refusée ; trimestre mal formé : refusé (3 refus attendus)
select liquider_tva(:'eid', 'CA3', '2026-03-01', '2026-03-31');
select liquider_tva(:'eid', 'CA3', '2099-01-01', '2099-01-31');
select liquider_tva(:'eid', 'CA3', '2026-04-02', '2026-04-30');

-- Verrouillage de mars : encaissement, dépense avec TVA, émission, modification de l'OD (4 refus attendus)
insert into paiements(entreprise_id, facture_id, montant, date_paiement) values (:'eid', :'f1', 10, '2026-03-25');
insert into depenses(entreprise_id, fournisseur, compte, montant_ht, montant_tva, date_depense, date_paiement) values (:'eid','Free','626000',10,2,'2026-03-28','2026-03-28');
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cfr', '[{"designation":"B","quantite":1,"unite":"u","prix_unitaire_ht":10,"taux_tva":20}]') returning id as f4 \gset
select emettre_facture(:'f4', '2026-03-30');
delete from ecritures_od where piece_ref = 'TVA-CA3-202603';
-- … mais une dépense sans TVA, une dépense de mars payée en avril et une OD de charge restent possibles
insert into depenses(entreprise_id, fournisseur, compte, montant_ht, montant_tva, date_depense, date_paiement) values (:'eid','Poste','626000',5,0,'2026-03-28','2026-03-28');
insert into depenses(entreprise_id, fournisseur, compte, montant_ht, montant_tva, date_depense, date_paiement) values (:'eid','Orange','626000',50,10,'2026-03-29','2026-04-03');
insert into ecritures_od(entreprise_id, date_ecriture, libelle, compte_debit, compte_credit, montant) values (:'eid','2026-03-31','Frais','627000','512000',5);
update depenses set justificatif_path = 'x/ovh.pdf' where fournisseur = 'OVH';
select verifier((select count(*) from paiements where facture_id = :'f1') = 1, 'encaissement de mars refusé');

-- Avril : solde encaissé (105) + dépense Orange (10) : 95 dus, crédit 315 imputé → crédit restant 220
insert into paiements(entreprise_id, facture_id, montant, date_paiement) values (:'eid', :'f1', 655, '2026-04-10');
select liquider_tva(:'eid', 'CA3', '2026-04-01', '2026-04-30') as d_avril \gset
select verifier((select credit_anterieur from declarations_tva where id = :'d_avril') = 315, 'crédit antérieur repris (ligne 22)');
select verifier((select credit_impute from declarations_tva where id = :'d_avril') = 95, 'crédit imputé à hauteur de la TVA due');
select verifier((select credit_a_reporter from declarations_tva where id = :'d_avril') = 220, 'crédit restant à reporter');
select verifier((select sum(debit - credit) from ecritures where entreprise_id = :'eid' and compte_num = '445670') = 220, '445670 après imputation');
select verifier((select sum(credit - debit) from ecritures where entreprise_id = :'eid' and compte_num = '445710' and date_ecriture <= '2026-04-30') = 0, '445710 soldé (TVA intégralement encaissée et imputée)');

-- Membre : ne peut pas annuler ; mars non annulable avant avril ; expert-comptable : lecture seule (3 refus attendus)
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select annuler_liquidation_tva(:'d_avril');
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select annuler_liquidation_tva(:'d_mars');
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select liquider_tva(:'eid', 'CA3', '2026-05-01', '2026-05-31');
select verifier((select count(*) from declarations_tva) = 2, 'expert-comptable : déclarations lisibles');
-- écriture directe dans la table des déclarations : refusée à tous (RLS, 1 refus attendu)
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into declarations_tva(entreprise_id, formulaire, debut, fin, piece_ref, collectee, deductible) values (:'eid','CA3','2026-06-01','2026-06-30','X',0,0);

-- Annulation dans l'ordre par l'administrateur : OD supprimées, période déverrouillée
select annuler_liquidation_tva(:'d_avril');
select annuler_liquidation_tva(:'d_mars');
select verifier((select count(*) from ecritures_od where piece_ref like 'TVA-%') = 0, 'OD de liquidation supprimées');
insert into paiements(entreprise_id, facture_id, montant, date_paiement) values (:'eid', :'f1', 0.01, '2026-03-25');
-- (refus attendu : reste dû dépassé, mais plus de verrouillage TVA)
select verifier((select count(*) from declarations_tva) = 0, 'déclarations annulées');

-- Fonctions internes : aucune exécution directe ; fonctions publiques : pas d'accès anonyme
reset role;
select verifier(not has_function_privilege('authenticated', 'public._garde_tva_declaree()', 'execute'), 'garde interne non exécutable');
select verifier(not has_function_privilege('anon', 'public._garde_tva_declaree()', 'execute'), 'garde interne : anon');
select verifier(not has_function_privilege('anon', 'public.liquider_tva(uuid, text, date, date, numeric, jsonb)', 'execute'), 'liquidation : anon');
select verifier(not has_function_privilege('anon', 'public.donnees_tva(uuid, date, date)', 'execute'), 'données TVA : anon');
select verifier(not has_function_privilege('anon', 'public.mouvements_comptes(uuid, date, date)', 'execute'), 'mouvements : anon');
select 'scénario déclarations TVA terminé' as fin;
