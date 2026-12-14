\set QUIET on
-- Jetons de partage avec pgcrypto dans le schéma « extensions » (comme sur Supabase, cf. 0015)
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom) values (:'eid','ACME') returning id as cid \gset
insert into devis(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"Audit","quantite":1,"unite":"j","prix_unitaire_ht":650,"taux_tva":20}]') returning id as did \gset
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":100,"taux_tva":20}]') returning id as fid \gset
select (emettre_facture(:'fid', current_date)).statut as statut_facture;
insert into devis(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"Suivi","quantite":1,"unite":"j","prix_unitaire_ht":650,"taux_tva":20}]') returning id as did2 \gset
-- utilisateur : devis et facture émise
select creer_partage('devis', :'did') as jeton_devis \gset
select length(:'jeton_devis') = 32 and :'jeton_devis' ~ '^[A-Za-z0-9_-]+$' as jeton_devis_ok;
select length(creer_partage('facture', :'fid')) = 32 as jeton_facture_ok;
-- la fonction interne reste interdite aux utilisateurs
select _creer_partage('devis', :'did', :'eid');
-- serveur (envoi automatique) : retrouve le jeton existant, en crée un pour un nouveau document
reset role; set role service_role;
select _creer_partage('devis', :'did', :'eid') = :'jeton_devis' as meme_jeton;
select length(_creer_partage('devis', :'did2', :'eid')) = 32 as jeton_serveur_ok;
reset role; set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select count(*) = 3 as trois_partages from partages;
