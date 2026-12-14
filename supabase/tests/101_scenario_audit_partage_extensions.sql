\set QUIET on
-- Sur Supabase, pgcrypto vit dans le schéma « extensions » : on le reproduit.
create schema extensions;
alter extension pgcrypto set schema extensions;
grant usage on schema extensions to anon, authenticated;
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom) values (:'eid','ACME') returning id as cid \gset
insert into devis(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"Audit","quantite":1,"unite":"j","prix_unitaire_ht":650,"taux_tva":20}]') returning id as did \gset
select length(creer_partage('devis', :'did')) as longueur_jeton;
reset role;
select length(_creer_partage('devis', :'did', :'eid')) as longueur_jeton_auto;
