\set QUIET on
-- Lien public /p/[jeton]/pdf : chemin de l'archive lu par le serveur seulement (0021, section 2)
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
grant usage on schema public to anon, service_role;
grant all on all tables in schema public to service_role;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom) values (:'eid','ACME') returning id as cid \gset
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":100,"taux_tva":20}]') returning id as fid \gset
select numero from emettre_facture(:'fid') \gset
select creer_partage('facture', :'fid') as jf \gset
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"B","quantite":1,"unite":"u","prix_unitaire_ht":50,"taux_tva":20}]') returning id as f2 \gset
select numero from emettre_facture(:'f2') \gset
select creer_partage('facture', :'f2') as jf2 \gset
insert into devis(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":1,"taux_tva":20}]') returning id as did \gset
select creer_partage('devis', :'did') as jd \gset
-- un membre n'appelle pas la fonction interne (refus attendu)
select _archive_facture_publique(:'jf');
reset role;
set role service_role;
select _enregistrer_archive_facturx(:'fid', :'eid' || '/2026/FA-archive.pdf') as chemin \gset
-- Serveur : chemin de l'archive de la facture du jeton ; null sans archive, pour un devis ou un jeton inconnu
select verifier(_archive_facture_publique(:'jf') = :'chemin', 'chemin de l''archive');
select verifier(_archive_facture_publique(:'jf2') is null, 'facture sans archive');
select verifier(_archive_facture_publique(:'jd') is null, 'jeton de devis');
select verifier(_archive_facture_publique('jeton-inexistant-0123456789') is null, 'jeton inconnu');
select verifier(_archive_facture_publique('x') is null, 'jeton mal formé');
select verifier(_archive_facture_publique(null) is null, 'jeton nul');
reset role;
-- Visiteur anonyme : la page publique ne révèle toujours pas le chemin, et la fonction interne lui est fermée
set role anon;
select set_config('test.jf', :'jf', false) as x \gset
do $$ begin
  perform verifier(not (document_public(current_setting('test.jf'), false)->'document' ? 'facturx_path'), 'chemin exposé au public');
end $$;
select _archive_facture_publique(:'jf');
reset role;
