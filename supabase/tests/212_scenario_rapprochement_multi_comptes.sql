\set QUIET on
-- Rapprochement sur deux comptes : chaque opération importée porte son compte, l'encaissement, la dépense ou l'OD
-- créés par le rapprochement mouvementent le 512xxx de ce compte ; virement interne via 580000 (soldé quand les deux
-- relevés sont rapprochés), anti-doublon par compte, annulation, garde des écritures de virement, équilibre.
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
create function public.solde_compte(p_entreprise uuid, p_compte text) returns numeric language sql as $$
  select coalesce(sum(debit - credit), 0) from public.ecritures where entreprise_id = p_entreprise and compte_num = p_compte $$;
grant execute on function public.solde_compte(uuid, text) to authenticated;
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'), ('22222222-2222-2222-2222-222222222222','b@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as ea \gset
select id as principal from comptes_bancaires where entreprise_id = :'ea' and par_defaut \gset
select creer_compte_bancaire(:'ea', 'Qonto', 'Qonto', 'FR1420041010050500013M02606', '') as qonto \gset
insert into clients(entreprise_id, nom) values (:'ea','ACME') returning id as cid \gset
insert into factures(entreprise_id, client_id, lignes) values (:'ea', :'cid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":1000,"taux_tva":20}]') returning id as fid \gset
select numero from emettre_facture(:'fid');
insert into depenses(entreprise_id, fournisseur, compte, montant_ht, montant_tva) values (:'ea','OVH','651000',10,2) returning id as did \gset
select verifier((select compte_bancaire_id is null from depenses where id = :'did'), 'dépense non payée : sans compte');

-- Import : sans compte précisé → compte par défaut ; même empreinte acceptée sur un autre compte, refusée sur le même
insert into operations_bancaires(entreprise_id, date_operation, libelle, montant, empreinte) values
  (:'ea', current_date, 'VIR VERS QONTO', -500, 'p1'),
  (:'ea', current_date, 'FRAIS', -3, 'commun');
insert into operations_bancaires(entreprise_id, compte_bancaire_id, date_operation, libelle, montant, empreinte) values
  (:'ea', :'qonto', current_date, 'VIR ACME FACTURE', 1200, 'q1'),
  (:'ea', :'qonto', current_date, 'VIR DEPUIS PRINCIPAL', 500, 'q2'),
  (:'ea', :'qonto', current_date, 'FRAIS', -3, 'commun'),
  (:'ea', :'qonto', current_date, 'PRLV OVH', -12, 'q4');
insert into operations_bancaires(entreprise_id, compte_bancaire_id, date_operation, libelle, montant, empreinte)
  values (:'ea', :'qonto', current_date, 'FRAIS', -3, 'commun') on conflict do nothing;
select verifier((select count(*) = 2 from operations_bancaires where compte_bancaire_id = :'principal'), 'compte par défaut à l''import');
select verifier((select count(*) = 4 from operations_bancaires where compte_bancaire_id = :'qonto'), 'doublon refusé sur le même compte seulement');
select id as op_p1 from operations_bancaires where empreinte = 'p1' \gset
select id as op_pfrais from operations_bancaires where empreinte = 'commun' and compte_bancaire_id = :'principal' \gset
select id as op_q1 from operations_bancaires where empreinte = 'q1' \gset
select id as op_q2 from operations_bancaires where empreinte = 'q2' \gset
select id as op_qfrais from operations_bancaires where empreinte = 'commun' and compte_bancaire_id = :'qonto' \gset
select id as op_q4 from operations_bancaires where empreinte = 'q4' \gset

-- Encaissement sur Qonto
select rapprocher_facture(:'op_q1', :'fid') as pid \gset
select verifier((select compte_bancaire_id = :'qonto' from paiements where id = :'pid'), 'encaissement sur le compte du relevé');
-- Dépense réglée depuis Qonto
select verifier(rapprocher_depense(:'op_q4', :'did') = :'did', 'dépense rapprochée');
select verifier((select compte_bancaire_id = :'qonto' from depenses where id = :'did'), 'dépense payée depuis le compte du relevé');
-- OD de frais sur chaque compte ; contrepartie bancaire refusée
select creer_od_depuis_operation(:'op_qfrais', '512000', 'Frais');
select creer_od_depuis_operation(:'op_qfrais', '512101', 'Frais');
select verifier(creer_od_depuis_operation(:'op_qfrais', '627000', 'Frais Qonto') is not null, 'OD Qonto');
select verifier(creer_od_depuis_operation(:'op_pfrais', '627000', 'Frais principal') is not null, 'OD principal');
select verifier((select compte_credit = '512101' from ecritures_od where libelle = 'Frais Qonto'), 'OD sur le 512 du relevé');
select verifier((select compte_credit = '512000' from ecritures_od where libelle = 'Frais principal'), 'OD sur 512000');

-- Virement interne : sortie rapprochée côté principal (création), entrée côté Qonto (même virement)
select rapprocher_virement_interne(:'op_p1', :'principal');
select rapprocher_virement_interne(:'op_p1', :'qonto') as vir \gset
select verifier((select count(*) = 1 from virements_internes), 'un virement');
select verifier((select compte_source_id = :'principal' and compte_destination_id = :'qonto' and montant = 500 from virements_internes), 'sens du virement');
select verifier(solde_compte(:'ea', '580000') = 0 and solde_compte(:'ea', '512101') = 1200 + 500 - 3 - 12,
                'virement enregistré des deux côtés dès le premier rapprochement');
select verifier(rapprocher_virement_interne(:'op_q2', :'principal') = :'vir', 'entrée rapprochée du même virement');
select verifier((select count(*) = 1 from virements_internes), 'toujours un seul virement');
select verifier((select count(*) = 6 from operations_bancaires where statut = 'rapprochee'), 'toutes les opérations rapprochées');

-- Soldes par compte
select verifier(solde_compte(:'ea', '512000') = -503, 'solde 512000');
select verifier(solde_compte(:'ea', '512101') = 1200 + 500 - 3 - 12, 'solde 512101');
select verifier(solde_compte(:'ea', '580000') = 0, '580000 soldé');
select verifier((select sum(debit) = sum(credit) from ecritures where entreprise_id = :'ea'), 'journal équilibré');
select verifier((select array_agg(compte_num order by compte_num) from soldes(:'ea', '2000-01-01', '2100-12-31') where compte_num like '5%')
                = array['512000', '512101', '580000'], 'balance par compte bancaire');

-- Opération rapprochée : compte non modifiable ; encaissement rapproché : compte non modifiable
update operations_bancaires set compte_bancaire_id = :'principal' where id = :'op_q1';
update paiements set compte_bancaire_id = :'principal' where id = :'pid';
-- Écritures du virement : ni modifiables ni supprimables à l'unité
select od_sortie_id as od_sortie from virements_internes \gset
delete from ecritures_od where id = :'od_sortie';
update ecritures_od set montant = 1 where id = :'od_sortie';

-- Annulation côté Qonto : l'opération est détachée, le virement reste ; nouveau rapprochement sur le même virement
select annuler_rapprochement(:'op_q2');
select verifier((select statut = 'a_traiter' and od_id is null from operations_bancaires where id = :'op_q2'), 'opération détachée');
select verifier((select count(*) = 2 from ecritures_od where piece_ref like 'VIR-%'), 'écritures du virement conservées');
select verifier(rapprocher_virement_interne(:'op_q2', :'principal') = :'vir', 'rapprochée à nouveau du même virement');
-- Second rapprochement du même côté : un nouveau virement (l'entrée existante est déjà prise)
insert into operations_bancaires(entreprise_id, compte_bancaire_id, date_operation, libelle, montant, empreinte)
  values (:'ea', :'qonto', current_date, 'VIR DEPUIS PRINCIPAL BIS', 500, 'q5') returning id as op_q5 \gset
select verifier(rapprocher_virement_interne(:'op_q5', :'principal') <> :'vir', 'nouveau virement');
select verifier(solde_compte(:'ea', '512000') = -1003, 'second virement débité du principal');

-- Suppression du virement : ses écritures disparaissent, ses opérations redeviennent à traiter
select supprimer_virement_interne(:'vir');
select verifier((select statut = 'a_traiter' from operations_bancaires where id = :'op_p1')
                and (select statut = 'a_traiter' from operations_bancaires where id = :'op_q2'), 'opérations du virement à traiter');
select verifier((select sum(debit) = sum(credit) from ecritures where entreprise_id = :'ea'), 'équilibre après suppression');
-- Opération à traiter : changement de compte permis
update operations_bancaires set compte_bancaire_id = :'principal' where id = :'op_q2';
select verifier((select compte_bancaire_id = :'principal' from operations_bancaires where id = :'op_q2'), 'compte changé avant rapprochement');

-- Encaissement manuel sur Qonto
insert into factures(entreprise_id, client_id, lignes) values (:'ea', :'cid', '[{"designation":"B","quantite":1,"unite":"u","prix_unitaire_ht":100,"taux_tva":20}]') returning id as fid2 \gset
select numero from emettre_facture(:'fid2');
insert into paiements(entreprise_id, facture_id, montant, compte_bancaire_id) values (:'ea', :'fid2', 120, :'qonto') returning id as pid2 \gset
select verifier((select compte_num = '512101' from ecritures where source_id = :'pid2' and ordre = 1), 'encaissement manuel sur 512101');

-- Isolement : B ne rapproche pas les opérations de A, ni vers un compte de A
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select creer_entreprise('Bêta Studio','732829320') as eb \gset
insert into operations_bancaires(entreprise_id, date_operation, libelle, montant, empreinte) values (:'eb', current_date, 'VIR', -50, 'b1') returning id as op_b \gset
select rapprocher_virement_interne(:'op_p1', :'qonto');
select rapprocher_virement_interne(:'op_b', :'qonto');
select verifier((select count(*) = 0 from virements_internes), 'B ne voit aucun virement de A');
