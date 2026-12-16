\set QUIET on
-- TVA internationale : livraison intracommunautaire (ue_biens) et export / hors UE (hors_ue)
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom, pays, regime_tva) values (:'eid','Berlin IT GmbH','Allemagne','ue_biens') returning id as cde \gset
insert into clients(entreprise_id, nom, pays, regime_tva) values (:'eid','Geneva Tech SA','Suisse','hors_ue') returning id as cch \gset
-- ue_biens : n° de TVA du client obligatoire (refus attendu)
insert into factures(entreprise_id, client_id, nature, lignes) values (:'eid', :'cde', 'biens', '[{"designation":"Routeur","quantite":2,"unite":"u","prix_unitaire_ht":450,"taux_tva":0}]') returning id as f1 \gset
select emettre_facture(:'f1');
update clients set tva_intra = 'DE136695976' where id = :'cde';
-- ue_biens : lignes à 0 % obligatoires (refus attendu)
insert into factures(entreprise_id, client_id, nature, lignes) values (:'eid', :'cde', 'biens', '[{"designation":"Routeur","quantite":1,"unite":"u","prix_unitaire_ht":450,"taux_tva":20}]') returning id as f2 \gset
select emettre_facture(:'f2');
select numero as n1 from emettre_facture(:'f1') \gset
select verifier((select total_tva = 0 and total_ttc = 900 and client_snapshot->>'regime_tva' = 'ue_biens' and client_snapshot->>'tva_intra' = 'DE136695976' from factures where id = :'f1'), 'livraison intracom émise à 0 %');
-- hors_ue : pas de n° de TVA exigé, mais 0 % obligatoire (refus attendu), export de biens et prestation de services
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cch', '[{"designation":"Développement","quantite":5,"unite":"j","prix_unitaire_ht":600,"taux_tva":20}]') returning id as f3 \gset
select emettre_facture(:'f3');
update factures set lignes = '[{"designation":"Développement","quantite":5,"unite":"j","prix_unitaire_ht":600,"taux_tva":0}]' where id = :'f3';
select numero as n3 from emettre_facture(:'f3') \gset
insert into factures(entreprise_id, client_id, nature, lignes) values (:'eid', :'cch', 'biens', '[{"designation":"Serveur","quantite":1,"unite":"u","prix_unitaire_ht":2000,"taux_tva":0}]') returning id as f4 \gset
select numero as n4 from emettre_facture(:'f4') \gset
select verifier((select bool_and(total_tva = 0 and client_snapshot->>'regime_tva' = 'hors_ue') from factures where id in (:'f3', :'f4')), 'export émis à 0 %');
-- Régime figé à l'émission : le client repasse en France, la facture garde son régime ; avoir à 0 % accepté
update clients set regime_tva = 'france' where id = :'cch';
select verifier((select client_snapshot->>'regime_tva' from factures where id = :'f4') = 'hors_ue', 'régime figé');
select creer_avoir(:'f4') as av \gset
update clients set regime_tva = 'hors_ue' where id = :'cch';
select numero as nav from emettre_facture(:'av') \gset
-- TVA collectée : aucune sur ces opérations
select verifier(coalesce((select sum(credit - debit) from soldes(:'eid', '1900-01-01', '2100-12-31') where compte_num like '4457%'), 0) = 0, 'aucune TVA collectée');
reset role;
