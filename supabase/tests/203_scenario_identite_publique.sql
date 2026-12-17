\set QUIET on
-- Lien client (0026, section 5) : couleur et présence du logo seulement, pour un jeton valide ;
-- chemin du fichier lu par le serveur seulement ; aucune donnée de réglage dans document_public().
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
grant execute on function public.verifier(boolean, text) to anon, authenticated, service_role;
grant usage on schema public to anon, service_role;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom) values (:'eid','ACME') returning id as cid \gset
insert into identite_documents(entreprise_id, couleur_accent, intro_facture, logo_chemin, logo_maj, logo_largeur, logo_hauteur)
  values (:'eid', '#9f1239', 'Bonjour', :'eid' || '/logo-0b1e2f3a-0000-4000-8000-000000000001.png', '2026-12-01 10:00:00+00', 600, 200);
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":100,"taux_tva":20}]') returning id as fid \gset
select numero from emettre_facture(:'fid') \gset
select creer_partage('facture', :'fid') as jf \gset
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"B","quantite":1,"unite":"u","prix_unitaire_ht":50,"taux_tva":20}]') returning id as fb \gset
insert into devis(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":1,"taux_tva":20}]') returning id as did \gset
select creer_partage('devis', :'did') as jd \gset
-- un membre n'appelle pas la fonction interne (refus attendu)
select _logo_document_public(:'jf');
reset role;
-- partage d'un brouillon (insertion directe, impossible par creer_partage) : rien n'est exposé
insert into partages(entreprise_id, type, document_id, jeton) values (:'eid', 'facture', :'fb', 'jeton-brouillon-0123456789abcdef');

set role anon;
select set_config('test.jf', :'jf', false), set_config('test.jd', :'jd', false) \gset
do $$
declare v jsonb;
begin
  v := identite_document_public(current_setting('test.jf'));
  perform verifier(v = jsonb_build_object('couleur_accent', '#9f1239', 'logo', true, 'logo_version', 1796119200), 'strict nécessaire : ' || v::text);
  perform verifier(identite_document_public(current_setting('test.jd')) ->> 'couleur_accent' = '#9f1239', 'devis partagé');
  perform verifier(identite_document_public('jeton-brouillon-0123456789abcdef') is null, 'facture brouillon');
  perform verifier(identite_document_public('jeton-inexistant-0123456789') is null, 'jeton inconnu');
  perform verifier(identite_document_public('x') is null, 'jeton mal formé');
  perform verifier(identite_document_public(null) is null, 'jeton nul');
  -- document_public n'expose ni chemin du logo ni réglages
  perform verifier(position('logo-0b1e2f3a' in document_public(current_setting('test.jf'), false)::text) = 0, 'chemin du logo exposé');
  perform verifier(not (document_public(current_setting('test.jf'), false) -> 'entreprise' ? 'intro_facture'), 'réglages exposés');
end $$;
-- fonction interne fermée au public (refus attendu)
select _logo_document_public(:'jf');
reset role;

set role service_role;
select verifier(_logo_document_public(:'jf') = :'eid' || '/logo-0b1e2f3a-0000-4000-8000-000000000001.png', 'serveur : chemin du logo');
select verifier(_logo_document_public(:'jd') is not null, 'serveur : logo du devis');
select verifier(_logo_document_public('jeton-brouillon-0123456789abcdef') is null, 'serveur : brouillon');
select verifier(_logo_document_public('jeton-inexistant-0123456789') is null, 'serveur : jeton inconnu');
reset role;
-- Entreprise sans réglage : rien (null), la page garde sa présentation d'origine
delete from identite_documents where entreprise_id = :'eid';
set role anon;
select set_config('test.jf', :'jf', false) \gset
do $$ begin perform verifier(identite_document_public(current_setting('test.jf')) is null, 'sans réglage'); end $$;
reset role;
