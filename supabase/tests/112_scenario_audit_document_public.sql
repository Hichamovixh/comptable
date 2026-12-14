\set QUIET on
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
update entreprises set iban = 'FR7630006000011234567890189', relances_auto = true where id = :'eid';
insert into clients(entreprise_id, nom, email) values (:'eid','ACME','c@acme.fr') returning id as cid \gset
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":1000,"taux_tva":20}]') returning id as fid \gset
select numero from emettre_facture(:'fid');
select creer_partage('facture', :'fid') as jf \gset
insert into devis(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":1,"taux_tva":20}]') returning id as did \gset
select creer_partage('devis', :'did') as jd \gset
reset role; set role anon;
select set_config('test.jf', :'jf', false) as x1, set_config('test.jd', :'jd', false) as x2 \gset
do $$
declare f jsonb := document_public(current_setting('test.jf'), false); d jsonb := document_public(current_setting('test.jd'), false);
begin
  perform verifier(f->'document'->>'numero' is not null and f->'entreprise'->>'iban' is not null
                   and f->'document'->'societe_snapshot'->>'raison_sociale' is not null and f->'client'->>'nom' = 'ACME', 'contenu utile manquant');
  perform verifier(not (f->'document' ?| array['id', 'client_id', 'entreprise_id', 'devis_id', 'facture_origine_id', 'facturx_path']), 'identifiants du document');
  perform verifier(not (f->'document'->'client_snapshot' ?| array['id', 'entreprise_id']), 'identifiants de l''instantané client');
  perform verifier(not (f->'document'->'societe_snapshot' ?| array['id', 'debut_exercice', 'regime_fiscal']), 'réglages dans l''instantané société');
  perform verifier(not (f->'entreprise' ?| array['id', 'relances_auto', 'stripe_customer_id', 'abonnement_statut', 'debut_exercice']), 'réglages de l''entreprise');
  perform verifier(not (f->'client' ?| array['id', 'entreprise_id']), 'identifiants du client');
  perform verifier(not (d->'document' ?| array['id', 'client_id', 'entreprise_id', 'reponse_ip']), 'identifiants du devis');
end $$;
