\set QUIET on
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom) values (:'eid','ACME') returning id as cid \gset
insert into devis(entreprise_id, client_id, objet, lignes) values (:'eid', :'cid', 'Refonte site',
 '[{"designation":"Développement","quantite":10,"unite":"j","prix_unitaire_ht":500,"taux_tva":20},{"designation":"Livre","quantite":2,"unite":"u","prix_unitaire_ht":50,"taux_tva":5.5}]') returning id as did \gset
select creer_acompte(:'did', 30) as a1 \gset
select objet, total_ht, total_tva, total_ttc, est_acompte from factures where id = :'a1';
select l->>'designation' as ligne, l->>'prix_unitaire_ht' as pu, l->>'taux_tva' as tva from factures, jsonb_array_elements(lignes) l where id = :'a1';
select convertir_devis(:'did');
select numero from emettre_facture(:'a1');
select creer_acompte(:'did', 80);
select creer_acompte(:'did', 0);
select convertir_devis(:'did') as solde \gset
select total_ht, total_tva, total_ttc from factures where id = :'solde';
select l->>'designation' as ligne, l->>'prix_unitaire_ht' as pu from factures, jsonb_array_elements(lignes) l where id = :'solde';
select numero from emettre_facture(:'solde');
-- CA total = devis, TVA totale = devis
select sum(credit - debit) filter (where compte_num like '70%') as ca, sum(credit - debit) filter (where compte_num = '445710') as tva,
       sum(debit - credit) filter (where compte_num = '411000') as clients from ecritures;
select total_ht, total_tva, total_ttc from devis;
select creer_acompte(:'did', 10);
