\set QUIET on
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom) values (:'eid','ACME') returning id as cid \gset
insert into devis(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"Audit","quantite":1,"unite":"j","prix_unitaire_ht":650,"taux_tva":20}]') returning id as did \gset
insert into devis(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"Autre","quantite":1,"unite":"j","prix_unitaire_ht":650,"taux_tva":20}]') returning id as did2 \gset
select creer_partage('devis', :'did') as jeton \gset
-- jeton devinable, document ou compteur modifiés : refusés
insert into partages(entreprise_id, type, document_id, jeton) values (:'eid', 'devis', :'did2', 'abc');
update partages set jeton = 'jetonfacileadevinerxxxxxxxxxxxxxxxxx' where jeton = :'jeton';
update partages set document_id = :'did2' where jeton = :'jeton';
-- trace d'envoi et consultation : autorisées
select noter_envoi(:'jeton', 'client@acme.fr');
reset role; set role anon;
select (document_public(:'jeton'))->'document'->>'numero' is not null as anon_voit;
reset role; set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
-- remise à zéro du compteur de consultations : refusée
update partages set vues = 0, vu_le = null where jeton = :'jeton';
select verifier((select vues = 1 and envoye_a = 'client@acme.fr' from partages where jeton = :'jeton'), 'trace d''envoi ou compteur');
