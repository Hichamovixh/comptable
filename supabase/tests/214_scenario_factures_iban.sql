\set QUIET on
-- IBAN des factures : celui du compte choisi (sinon du compte par défaut), figé dans l'instantané société à l'émission
-- (impression, QR code EPC, Factur-X), choix modifiable sur brouillon seulement, compte actif de la même entreprise,
-- page publique sans identifiant interne.
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'), ('22222222-2222-2222-2222-222222222222','b@x.fr');
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select creer_entreprise('Bêta Studio','732829320') as eb \gset
select id as principal_b from comptes_bancaires where entreprise_id = :'eb' \gset
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as ea \gset
update entreprises set iban = 'FR7630006000011234567890189', bic = 'AGRIFRPP' where id = :'ea';
select id as principal from comptes_bancaires where entreprise_id = :'ea' and par_defaut \gset
select creer_compte_bancaire(:'ea', 'Qonto', 'Qonto', 'FR1420041010050500013M02606', 'QNTOFRP1') as qonto \gset
select creer_compte_bancaire(:'ea', 'Ancien compte', '', 'DE89370400440532013000', '') as ancien \gset
insert into clients(entreprise_id, nom) values (:'ea','ACME') returning id as cid \gset
\set lignes '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":100,"taux_tva":20}]'

-- Sans choix : compte par défaut
insert into factures(entreprise_id, client_id, lignes) values (:'ea', :'cid', :'lignes') returning id as f1 \gset
select numero from emettre_facture(:'f1');
select verifier((select societe_snapshot->>'iban' = 'FR7630006000011234567890189' and societe_snapshot->>'bic' = 'AGRIFRPP' from factures where id = :'f1'),
                'IBAN du compte par défaut');
select verifier((select compte_bancaire_id = :'principal' from factures_compte_bancaire where facture_id = :'f1'), 'compte retenu mémorisé');

-- Compte choisi sur le brouillon (modifiable tant qu'il est brouillon)
insert into factures(entreprise_id, client_id, lignes) values (:'ea', :'cid', :'lignes') returning id as f2 \gset
insert into factures_compte_bancaire(facture_id, entreprise_id, compte_bancaire_id) values (:'f2', :'ea', :'ancien');
update factures_compte_bancaire set compte_bancaire_id = :'qonto' where facture_id = :'f2';
select numero from emettre_facture(:'f2');
select verifier((select societe_snapshot->>'iban' = 'FR1420041010050500013M02606' and societe_snapshot->>'bic' = 'QNTOFRP1' from factures where id = :'f2'),
                'IBAN du compte choisi');
-- Émise : choix figé
update factures_compte_bancaire set compte_bancaire_id = :'principal' where facture_id = :'f2';
delete from factures_compte_bancaire where facture_id = :'f2';
select verifier((select compte_bancaire_id = :'qonto' from factures_compte_bancaire where facture_id = :'f2'), 'choix figé à l''émission');
-- Un nouveau compte par défaut ne change pas les factures émises
select definir_compte_bancaire_defaut(:'qonto');
select verifier((select societe_snapshot->>'iban' = 'FR7630006000011234567890189' from factures where id = :'f1'), 'instantané inchangé');
select definir_compte_bancaire_defaut(:'principal');

-- Compte archivé : brouillons ramenés au compte par défaut, choix refusé
insert into factures(entreprise_id, client_id, lignes) values (:'ea', :'cid', :'lignes') returning id as f3 \gset
insert into factures_compte_bancaire(facture_id, entreprise_id, compte_bancaire_id) values (:'f3', :'ea', :'ancien');
select archiver_compte_bancaire(:'ancien');
select verifier(not exists (select 1 from factures_compte_bancaire where facture_id = :'f3'), 'brouillon ramené au compte par défaut');
insert into factures_compte_bancaire(facture_id, entreprise_id, compte_bancaire_id) values (:'f3', :'ea', :'ancien');
select numero from emettre_facture(:'f3');
select verifier((select societe_snapshot->>'iban' = 'FR7630006000011234567890189' from factures where id = :'f3'), 'IBAN par défaut après archivage');

-- Compte d'une autre entreprise, facture d'une autre entreprise : refusés
insert into factures(entreprise_id, client_id, lignes) values (:'ea', :'cid', :'lignes') returning id as f4 \gset
insert into factures_compte_bancaire(facture_id, entreprise_id, compte_bancaire_id) values (:'f4', :'ea', :'principal_b');

-- Page publique : IBAN choisi, aucun identifiant de compte
select creer_partage('facture', :'f2') as jf \gset
reset role; set role anon;
select set_config('test.jf', :'jf', false) as x1 \gset
do $$
declare f jsonb := document_public(current_setting('test.jf'), false);
begin
  perform verifier(f->'document'->'societe_snapshot'->>'iban' = 'FR1420041010050500013M02606', 'IBAN choisi sur la page publique');
  perform verifier(not (f::text ilike '%compte_bancaire%'), 'aucun identifiant de compte bancaire');
end $$;
select count(*) from factures_compte_bancaire;

-- B ne lit ni ne modifie les choix de A
reset role; set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select verifier((select count(*) = 0 from factures_compte_bancaire), 'B ne voit pas les choix de A');
insert into factures_compte_bancaire(facture_id, entreprise_id, compte_bancaire_id) values (:'f4', :'eb', :'principal_b');
insert into factures_compte_bancaire(facture_id, entreprise_id, compte_bancaire_id) values (:'f4', :'ea', :'principal_b');
