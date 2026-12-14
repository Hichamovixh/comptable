\set QUIET on
-- Facture de solde : un acompte annulé par avoir n'est pas (ou partiellement) déduit (0017, section 3)
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom) values (:'eid','ACME') returning id as cid \gset
-- Devis 1 000 HT (20 %) ; acompte A1 30 % (300) entièrement annulé, acompte A2 20 % (200) annulé pour 50
insert into devis(entreprise_id, client_id, objet, lignes) values (:'eid', :'cid', 'Mission',
 '[{"designation":"Conseil","quantite":2,"unite":"j","prix_unitaire_ht":500,"taux_tva":20}]') returning id as did \gset
select creer_acompte(:'did', 30) as a1 \gset
select numero from emettre_facture(:'a1');
select creer_avoir(:'a1') as av1 \gset
select numero from emettre_facture(:'av1');
select creer_acompte(:'did', 20) as a2 \gset
select numero from emettre_facture(:'a2');
select creer_avoir(:'a2') as av2 \gset
update factures set lignes = '[{"designation":"Annulation partielle","quantite":1,"unite":"","prix_unitaire_ht":50,"taux_tva":20}]' where id = :'av2';
select numero from emettre_facture(:'av2');
-- acomptes nets : 150 ; un nouvel acompte de 80 % (800) reste possible (950 ≤ 1 000), 90 % non (refus attendu)
select creer_acompte(:'did', 90);
select creer_acompte(:'did', 80) as a3 \gset
delete from factures where id = :'a3';
select convertir_devis(:'did') as solde \gset
select l->>'designation' as ligne, l->>'prix_unitaire_ht' as pu from factures, jsonb_array_elements(lignes) l where id = :'solde';
-- solde = 1 000 − 150 (seule la part non créditée de A2) = 850 HT
select verifier((select total_ht = 850 and total_tva = 170 from factures where id = :'solde'), 'montant du solde');
select verifier((select count(*) = 2 from factures, jsonb_array_elements(lignes) where id = :'solde'), 'acompte annulé déduit');
select numero from emettre_facture(:'solde');
-- CA total = devis (1 000) : acomptes − avoirs + solde
select verifier((select sum(credit - debit) filter (where compte_num like '70%') = 1000
                    and sum(credit - debit) filter (where compte_num = '445710') = 200 from ecritures), 'CA et TVA totaux');
