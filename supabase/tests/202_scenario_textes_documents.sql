\set QUIET on
-- Textes et conditions de paiement des documents (0026, section 4) : repris des réglages à la création
-- (application, conversion d'un devis, duplication, acompte, avoir), modifiables par document, figés à
-- l'émission de la facture et à l'acceptation en ligne du devis.
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
grant execute on function public.verifier(boolean, text) to authenticated, anon;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom) values (:'eid','ACME') returning id as cid \gset
-- 0) Sans réglage : documents inchangés (textes vides, pas d'escompte, pas de mode préféré)
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":100,"taux_tva":20}]') returning id as f0 \gset
select verifier((select texte_intro = '' and texte_conclusion = '' and escompte_taux = 0 and escompte_jours = 0 and mode_reglement = '' from factures where id = :'f0'), 'facture sans réglage');
-- 1) Réglages de l'entreprise
insert into identite_documents(entreprise_id, intro_devis, conclusion_devis, intro_facture, conclusion_facture, escompte_taux, escompte_jours, mode_reglement)
  values (:'eid', 'Voici notre proposition.', 'Bon pour accord.', 'Voici votre facture.', 'Merci !', 2, 8, 'virement');
-- devis : textes par défaut
insert into devis(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"Audit","quantite":1,"unite":"j","prix_unitaire_ht":650,"taux_tva":20}]') returning id as did \gset
select verifier((select texte_intro = 'Voici notre proposition.' and texte_conclusion = 'Bon pour accord.' from devis where id = :'did'), 'devis : textes par défaut');
-- devis : textes propres au document (y compris vides) conservés
insert into devis(entreprise_id, client_id, lignes, texte_intro, texte_conclusion) values (:'eid', :'cid', '[]', 'Proposition spéciale', '') returning id as d2 \gset
select verifier((select texte_intro = 'Proposition spéciale' and texte_conclusion = '' from devis where id = :'d2'), 'devis : textes saisis');
-- facture : textes et conditions par défaut
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":100,"taux_tva":20}]') returning id as fid \gset
select verifier((select texte_intro = 'Voici votre facture.' and texte_conclusion = 'Merci !' and escompte_taux = 2 and escompte_jours = 8 and mode_reglement = 'virement' from factures where id = :'fid'), 'facture : réglages par défaut');
-- facture : conditions propres au document
insert into factures(entreprise_id, client_id, lignes, escompte_taux, escompte_jours, mode_reglement, texte_intro)
  values (:'eid', :'cid', '[]', 0, 0, 'cheque', '') returning id as f2 \gset
select verifier((select escompte_taux = 0 and mode_reglement = 'cheque' and texte_intro = '' and texte_conclusion = 'Merci !' from factures where id = :'f2'), 'facture : conditions saisies');
-- escompte sans délai (refus attendu)
update factures set escompte_taux = 3, escompte_jours = 0 where id = :'f2';
-- mode inconnu (refus attendu)
update factures set mode_reglement = 'troc' where id = :'f2';
-- brouillon modifiable
update factures set texte_intro = 'Intro modifiée', escompte_taux = 1.5, escompte_jours = 10 where id = :'fid';
-- 2) Conversion d'un devis : facture avec les textes et conditions par défaut des factures
select convertir_devis(:'did') as fconv \gset
select verifier((select texte_intro = 'Voici votre facture.' and escompte_taux = 2 and mode_reglement = 'virement' from factures where id = :'fconv'), 'devis converti');
-- 3) Émission : textes et conditions figés (refus attendu)
select numero from emettre_facture(:'fid') \gset
select verifier((select texte_intro = 'Intro modifiée' and escompte_taux = 1.5 from factures where id = :'fid'), 'facture émise');
update factures set texte_conclusion = 'Autre' where id = :'fid';
update factures set escompte_taux = 0, escompte_jours = 0 where id = :'fid';
-- 4) Avoir : ni texte commercial ni condition de règlement
select creer_avoir(:'fid') as aid \gset
select verifier((select texte_intro = '' and texte_conclusion = '' and escompte_taux = 0 and mode_reglement = '' from factures where id = :'aid'), 'avoir');
-- 5) Réglages modifiés ensuite : documents existants inchangés
update identite_documents set intro_facture = 'Nouvelle intro', escompte_taux = 0, escompte_jours = 0 where entreprise_id = :'eid';
select verifier((select texte_intro = 'Intro modifiée' and escompte_taux = 1.5 from factures where id = :'fid'), 'facture émise inchangée');
select verifier((select texte_intro = 'Voici votre facture.' from factures where id = :'fconv'), 'brouillon existant inchangé');
-- 6) Devis accepté en ligne : textes figés (refus attendu), autre devis toujours modifiable
select creer_partage('devis', :'d2') as jeton \gset
reset role; set role anon;
select repondre_devis_public(:'jeton', true, 'Jean Client', 'OK', '1.2.3.4');
reset role; set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
update devis set texte_conclusion = 'Conditions changées' where id = :'d2';
insert into devis(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[]') returning id as d3 \gset
update devis set texte_conclusion = 'Conditions changées' where id = :'d3';
select verifier((select texte_conclusion = 'Conditions changées' from devis where id = :'d3'), 'devis non accepté modifiable');
-- texte trop long (refus attendu)
update devis set texte_intro = repeat('x', 2001) where id = :'d3';
reset role;
select verifier((select texte_conclusion = '' from devis where id = :'d2'), 'devis accepté inchangé');
