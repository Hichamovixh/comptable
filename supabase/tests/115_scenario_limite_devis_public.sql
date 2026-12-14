\set QUIET on
-- Réponse publique à un devis : 10 tentatives par lien et par heure (0017, section 2)
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom) values (:'eid','ACME') returning id as cid \gset
insert into devis(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"Audit","quantite":1,"unite":"j","prix_unitaire_ht":650,"taux_tva":20}]') returning id as did \gset
select creer_partage('devis', :'did') as jeton \gset
reset role; set role anon;
-- 10 tentatives invalides : erreurs renvoyées (et comptées), devis inchangé
select verifier(bool_and(r = 'Indiquez vos nom et prénom'), 'erreur renvoyée')
  from (select repondre_devis_public(:'jeton', true, 'X', '', '1.2.3.4') r from generate_series(1, 10)) t;
-- 11e : refusée (refus attendu), même avec des données valides
select repondre_devis_public(:'jeton', true, 'Jean Client', 'OK', '1.2.3.4');
-- jeton inconnu (refus attendu)
select repondre_devis_public('jeton-inconnu-xxxxxxxxxxxxxxxxxxxxxx', true, 'Jean Client', '', '');
-- le compteur n'est ni lisible ni modifiable par les visiteurs (refus attendus)
select * from tentatives_publiques;
delete from tentatives_publiques;
reset role;
select verifier((select statut = 'brouillon' and reponse_le is null from devis where id = :'did'), 'devis modifié par une tentative invalide');
-- une heure plus tard : de nouveau possible
update tentatives_publiques set debut = now() - interval '61 minutes';
set role anon;
select verifier(repondre_devis_public(:'jeton', true, 'Jean Client', 'OK', '1.2.3.4') = 'accepte', 'acceptation');
select verifier(repondre_devis_public(:'jeton', false, 'Jean Client', '', '') = 'Ce devis a déjà été accepté', 'double réponse');
reset role;
select verifier((select statut = 'accepte' and reponse_par = 'Jean Client' from devis where id = :'did'), 'devis accepté');
select verifier((select nombre = 2 from tentatives_publiques), 'tentatives comptées dans la nouvelle fenêtre');
