\set QUIET on
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom) values (:'eid','ACME') returning id as cid \gset
-- preuve forgée à la création : ignorée
insert into devis(entreprise_id, client_id, lignes, reponse_par, reponse_le) values (:'eid', :'cid', '[{"designation":"Audit","quantite":1,"unite":"j","prix_unitaire_ht":650,"taux_tva":20}]', 'Faux', now()) returning id as did \gset
select verifier((select reponse_par is null and reponse_le is null from devis where id = :'did'), 'preuve forgée à la création');
-- preuve forgée par mise à jour : refusée
update devis set reponse_par = 'Faux', reponse_le = now(), statut = 'accepte' where id = :'did';
select creer_partage('devis', :'did') as jeton \gset
reset role; set role anon;
select repondre_devis_public(:'jeton', true, 'Jean Client', 'OK', '1.2.3.4');
reset role; set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
-- devis accepté en ligne : preuve et contenu figés
update devis set reponse_par = 'Autre' where id = :'did';
update devis set lignes = '[{"designation":"Audit","quantite":1,"unite":"j","prix_unitaire_ht":6500,"taux_tva":20}]' where id = :'did';
update devis set statut = 'refuse' where id = :'did';
-- facturation possible
select convertir_devis(:'did') is not null as facture_creee;
select verifier((select reponse_par = 'Jean Client' and statut = 'accepte' and facture_id is not null from devis where id = :'did'), 'devis accepté');
