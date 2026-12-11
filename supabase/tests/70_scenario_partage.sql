\set QUIET on
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'),('33333333-3333-3333-3333-333333333333','i@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom) values (:'eid','ACME') returning id as cid \gset
insert into devis(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"Audit","quantite":1,"unite":"j","prix_unitaire_ht":650,"taux_tva":20}]') returning id as did \gset
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":100,"taux_tva":20}]') returning id as fid \gset
select creer_partage('facture', :'fid');
select creer_partage('devis', :'did') as jeton \gset
select creer_partage('devis', :'did') = :'jeton' as meme_jeton, length(:'jeton') as longueur;
select noter_envoi(:'jeton', 'client@acme.fr');
select statut from devis;
-- visiteur anonyme
reset role; set role anon;
select (document_public(:'jeton'))->'document'->>'numero' as anon_voit, (document_public(:'jeton'))->'entreprise' ? 'stripe_customer_id' as fuite_stripe;
select document_public('mauvais-jeton-xxxxxxxxxxxxxxxx') is null as jeton_faux_null;
select * from devis;
select repondre_devis_public(:'jeton', true, 'X', '', '1.2.3.4');
select repondre_devis_public(:'jeton', true, 'Jean Client', 'OK pour moi', '1.2.3.4');
select repondre_devis_public(:'jeton', false, 'Jean Client', '', '');
reset role; set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select statut, reponse_par from devis;
select vues, vu_le is not null as vu, envoye_a from partages where type='devis';
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select count(*) as partages_intrus from partages;
select creer_partage('devis', :'did');
