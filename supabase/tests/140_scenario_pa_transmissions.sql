\set QUIET on
-- Facture électronique : transmissions à la plateforme agréée (0020, sections 2, 5 et 6)
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'),('22222222-2222-2222-2222-222222222222','c@x.fr'),
  ('33333333-3333-3333-3333-333333333333','b@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
grant usage on schema public to service_role; grant all on all tables in schema public to service_role;
grant usage on schema public to anon;
-- Entreprise A (propriétaire 1, expert-comptable 2) et entreprise B (propriétaire 3)
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into clients(entreprise_id, nom, siren) values (:'eid','ACME','732829320') returning id as cid \gset
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"A","quantite":1,"unite":"u","prix_unitaire_ht":100,"taux_tva":20}]') returning id as fid \gset
insert into factures(entreprise_id, client_id, lignes) values (:'eid', :'cid', '[{"designation":"B","quantite":1,"unite":"u","prix_unitaire_ht":50,"taux_tva":20}]') returning id as bid \gset
select numero from emettre_facture(:'fid');
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select creer_entreprise('Autre SAS','732829320') as eid2 \gset
reset role;
insert into membres(entreprise_id, user_id, role, email) values (:'eid', '22222222-2222-2222-2222-222222222222', 'comptable', 'c@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
-- 1) Facture électronique non activée (refus attendu)
select demander_transmission_pa(:'fid', 'simulateur');
insert into pa_parametres(entreprise_id, active, adresse_electronique) values (:'eid', true, '552032534');
-- adresse électronique invalide (refus attendu)
update pa_parametres set adresse_electronique = 'a b<script>' where entreprise_id = :'eid';
-- 2) Brouillon : non transmissible (refus attendu)
select demander_transmission_pa(:'bid', 'simulateur');
-- 3) Demande valide, puis nouvel essai : même transmission « a_deposer »
select demander_transmission_pa(:'fid', 'simulateur') as tid \gset
select verifier(demander_transmission_pa(:'fid', 'simulateur') = :'tid', 'nouvel essai : même transmission');
select verifier((select statut from pa_transmissions where id = :'tid') = 'a_deposer', 'statut initial');
-- 4) L'utilisateur n'écrit ni statut ni transmission (aucune politique d'écriture : 0 ligne)
update pa_transmissions set statut = 'approuvee' where id = :'tid';
insert into pa_transmissions(entreprise_id, facture_id, fournisseur, statut) values (:'eid', :'fid', 'simulateur', 'approuvee');
delete from pa_transmissions where id = :'tid';
select verifier((select statut from pa_transmissions where id = :'tid') = 'a_deposer', 'statut inchangé par l''utilisateur');
-- ... ni n'appelle les fonctions internes (refus attendus)
select _pa_maj_statut(:'tid', 'approuvee', now(), null, null);
select _pa_enregistrer_depot(:'tid', 'PA-1', 'deposee', now());
select _pa_echec_depot(:'tid', 'x', true);
select _pa_noter_evenement('x:1', 'statut');
select _pa_entreprise_destinataire('552032534');
-- 5) Expert-comptable : lit, ne transmet pas (refus attendu)
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select verifier((select count(*) from pa_transmissions) = 1, 'comptable : lecture');
select demander_transmission_pa(:'fid', 'simulateur');
update pa_parametres set active = false where entreprise_id = :'eid';
select verifier((select active from pa_parametres where entreprise_id = :'eid'), 'comptable : paramètres inchangés');
-- 6) Autre entreprise : rien de visible, rien de transmissible (refus attendu)
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select verifier((select count(*) from pa_transmissions) = 0, 'isolement : transmissions');
select verifier((select count(*) from pa_parametres) = 0, 'isolement : paramètres');
select demander_transmission_pa(:'fid', 'simulateur');
reset role;
-- 7) anon : aucun accès (refus attendus)
set role anon;
select demander_transmission_pa(:'fid', 'simulateur');
select count(*) from pa_transmissions;
reset role;
-- 8) Serveur : dépôt, statuts, idempotence, statut final
set role service_role;
select _pa_enregistrer_depot(:'tid', 'SIM-1', 'deposee', '2026-12-15 10:00:00+00');
select _pa_enregistrer_depot(:'tid', 'SIM-1', 'deposee', '2026-12-15 10:00:00+00');
select verifier(_pa_maj_statut(:'tid', 'emise', '2026-12-15 10:01:00+00', null, 'simulateur:evt-1'), 'nouvel événement');
select verifier(not _pa_maj_statut(:'tid', 'emise', '2026-12-15 10:01:00+00', null, 'simulateur:evt-1'), 'événement rejoué ignoré');
select verifier(not _pa_maj_statut(:'tid', 'emise', '2026-12-15 10:01:00+00', null, null), 'même statut, même date ignoré');
-- événement plus ancien : historisé, statut courant conservé
select _pa_maj_statut(:'tid', 'deposee', '2026-12-15 09:59:00+00', 'retardataire', null);
select verifier((select statut from pa_transmissions where id = :'tid') = 'emise', 'statut courant conservé');
select _pa_maj_statut(:'tid', 'refusee', '2026-12-15 11:00:00+00', 'Montant erroné', null);
select _pa_maj_statut(:'tid', 'approuvee', '2026-12-15 12:00:00+00', null, null);
select verifier((select statut = 'refusee' and derniere_erreur = 'Montant erroné' and jsonb_array_length(historique) = 6
                 from pa_transmissions where id = :'tid'), 'statut final conservé, historique complet');
-- statut inconnu (refus attendu)
select _pa_maj_statut(:'tid', 'payee', now(), null, null);
-- déjà déposée (refus attendu)
select _pa_enregistrer_depot(:'tid', 'SIM-2', 'deposee', now());
reset role;
-- 9) Double transmission refusée (refus attendu) ; renvoi permis après un rejet
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select demander_transmission_pa(:'fid', 'simulateur');
reset role;
set role service_role;
update pa_transmissions set statut = 'rejetee' where id = :'tid';
reset role;
set role authenticated;
select demander_transmission_pa(:'fid', 'simulateur') as tid2 \gset
select verifier(:'tid2' <> :'tid', 'renvoi après rejet : nouvelle transmission');
reset role;
-- 10) Échec technique puis rejet définitif au dépôt
set role service_role;
select _pa_echec_depot(:'tid2', 'Plateforme injoignable', false);
select verifier((select statut = 'a_deposer' and tentatives = 1 from pa_transmissions where id = :'tid2'), 'échec technique : nouvel essai possible');
select _pa_echec_depot(:'tid2', 'Destinataire inconnu', true);
select verifier((select statut from pa_transmissions where id = :'tid2') = 'rejetee', 'rejet définitif');
-- la contrainte d'unicité refuse une 2e transmission vivante même au serveur (refus attendu)
insert into pa_transmissions(entreprise_id, facture_id, fournisseur, statut) values (:'eid', :'fid', 'simulateur', 'deposee');
insert into pa_transmissions(entreprise_id, facture_id, fournisseur, statut) values (:'eid', :'fid', 'simulateur', 'deposee');
-- facture d'une autre entreprise (refus attendu)
insert into pa_transmissions(entreprise_id, facture_id, fournisseur, statut) values (:'eid2', :'bid', 'simulateur', 'deposee');
-- destinataire d'une facture reçue : adresse déclarée ou SIREN d'une entreprise active
select verifier(_pa_entreprise_destinataire('552032534') = :'eid', 'routage par adresse');
select verifier(_pa_entreprise_destinataire('732829320') is null, 'entreprise non activée : pas de routage');
-- événements : idempotence
select verifier(_pa_noter_evenement('simulateur:evt-9', 'statut'), 'événement noté');
select verifier(not _pa_noter_evenement('simulateur:evt-9', 'statut'), 'événement déjà traité');
reset role;
set role authenticated;
select verifier((select count(*) from pa_evenements) = 0, 'événements illisibles pour les utilisateurs');
