\set QUIET on
-- E-reporting : demande, préparation, dépôt et statuts des déclarations (0024, sections 3, 6 et 7)
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'),('22222222-2222-2222-2222-222222222222','c@x.fr'),
  ('33333333-3333-3333-3333-333333333333','b@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
grant usage on schema public to service_role; grant all on all tables in schema public to service_role;
grant usage on schema public to anon;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select creer_entreprise('Autre SAS','732829320') as eid2 \gset
reset role;
insert into membres(entreprise_id, user_id, role, email) values (:'eid', '22222222-2222-2222-2222-222222222222', 'comptable', 'c@x.fr');
\set e1 '\'' 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' '\''
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
-- 1) Demande : facture électronique non activée (refus attendu)
select demander_ereporting(:'eid', 'transactions', '2026-11-01', '2026-11-30');
insert into pa_parametres(entreprise_id, active, adresse_electronique) values (:'eid', true, '552032534');
-- flux inconnu, période inversée, période en cours (refus attendus)
select demander_ereporting(:'eid', 'ventes', '2026-11-01', '2026-11-30');
select demander_ereporting(:'eid', 'transactions', '2026-11-30', '2026-11-01');
select demander_ereporting(:'eid', 'transactions', current_date - 5, current_date + 5);
select verifier(demander_ereporting(:'eid', 'transactions', '2026-11-01', '2026-11-30') is null, 'aucune déclaration encore');
-- 2) Expert-comptable : lecture seule (refus attendu) ; autre entreprise : introuvable (refus attendu)
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select demander_ereporting(:'eid', 'transactions', '2026-11-01', '2026-11-30');
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select demander_ereporting(:'eid', 'transactions', '2026-11-01', '2026-11-30');
-- 3) Paramètres : réglés par un administrateur, fréquence contrôlée (refus attendu)
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into ereporting_parametres(entreprise_id, active, debut, frequence_transactions) values (:'eid', true, '2026-09-01', 'decade');
update ereporting_parametres set frequence_paiements = 'hebdomadaire' where entreprise_id = :'eid';
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
update ereporting_parametres set active = false where entreprise_id = :'eid';
select verifier((select active from ereporting_parametres where entreprise_id = :'eid'), 'comptable : paramètres inchangés');
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select verifier((select count(*) from ereporting_parametres) = 0, 'isolement des paramètres');
-- insertion pour une autre entreprise (refus attendu)
insert into ereporting_parametres(entreprise_id, active) values (:'eid', false);
-- 4) Les utilisateurs n'écrivent pas les déclarations ni n'appellent les fonctions internes (refus attendus)
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into ereporting_declarations(entreprise_id, flux, debut, fin, frequence, fournisseur, donnees, empreinte)
  values (:'eid', 'transactions', '2026-11-01', '2026-11-30', 'mensuelle', 'simulateur', '{}', :e1);
select _ereporting_preparer(:'eid', 'transactions', '2026-11-01', '2026-11-10', 'decade', 'simulateur', '{}'::jsonb, :e1, 1, 10, 2, false);
reset role;
set role anon;
select demander_ereporting(:'eid', 'transactions', '2026-11-01', '2026-11-30');
reset role;
-- 5) Serveur : période sans opération → rien n'est créé ; sinon version 1 « à transmettre »
set role service_role;
select verifier(_ereporting_preparer(:'eid', 'transactions', '2026-11-01', '2026-11-10', 'decade', 'simulateur', '{"a":1}'::jsonb, :e1, 0, 0, 0, false) is null, 'période vide : rien');
-- période en cours, empreinte invalide, entreprise inconnue (refus attendus)
select _ereporting_preparer(:'eid', 'transactions', current_date, current_date, 'decade', 'simulateur', '{}'::jsonb, :e1, 1, 1, 0, false);
select _ereporting_preparer(:'eid', 'transactions', '2026-11-01', '2026-11-10', 'decade', 'simulateur', '{}'::jsonb, 'abc', 1, 1, 0, false);
select _ereporting_preparer('00000000-0000-0000-0000-000000000000', 'transactions', '2026-11-01', '2026-11-10', 'decade', 'simulateur', '{}'::jsonb, :e1, 1, 1, 0, false);
select _ereporting_preparer(:'eid', 'transactions', '2026-11-01', '2026-11-10', 'decade', 'simulateur', '{"v":1}'::jsonb, :e1, 3, 300, 60, false) as did \gset
select verifier(_ereporting_preparer(:'eid', 'transactions', '2026-11-01', '2026-11-10', 'decade', 'simulateur', '{"v":1}'::jsonb, :e1, 3, 300, 60, false) = :'did', 'même contenu : même déclaration');
-- recalcul avant dépôt : contenu remplacé, même déclaration
select verifier(_ereporting_preparer(:'eid', 'transactions', '2026-11-01', '2026-11-10', 'decade', 'simulateur', '{"v":2}'::jsonb, repeat('b', 64), 4, 400, 80, false) = :'did', 'recalcul : même déclaration');
select verifier((select version = 1 and statut = 'a_transmettre' and nb_operations = 4 and montant_ht = 400 and donnees = '{"v":2}'::jsonb
                 from ereporting_declarations where id = :'did'), 'contenu recalculé');
-- fin de période incohérente avec la déclaration existante (refus attendu)
select _ereporting_preparer(:'eid', 'transactions', '2026-11-01', '2026-11-30', 'mensuelle', 'simulateur', '{"v":2}'::jsonb, repeat('b', 64), 4, 400, 80, false);
-- 6) Échec technique puis dépôt accepté, statut idempotent
select _ereporting_echec_depot(:'did', 'Plateforme indisponible', false);
select verifier((select statut = 'a_transmettre' and tentatives = 1 and derniere_erreur = 'Plateforme indisponible' from ereporting_declarations where id = :'did'), 'erreur technique notée');
-- statut avant dépôt (refus attendu)
select _ereporting_maj_statut(:'did', 'acceptee', now(), null, null);
select _ereporting_enregistrer_depot(:'did', 'SIMER-1', 'deposee', '2026-12-01T10:00:00Z');
select _ereporting_enregistrer_depot(:'did', 'SIMER-1', 'deposee', '2026-12-01T10:00:00Z');
-- autre identifiant pour la même déclaration (refus attendu)
select _ereporting_enregistrer_depot(:'did', 'SIMER-2', 'deposee', now());
-- échec après dépôt (refus attendu)
select _ereporting_echec_depot(:'did', 'x', true);
-- statut inconnu (refus attendu)
select _ereporting_maj_statut(:'did', 'approuvee', now(), null, null);
select verifier(_ereporting_maj_statut(:'did', 'acceptee', '2026-12-01T10:02:00Z', null, 'simulateur:evt-1'), 'acceptée');
select verifier(not _ereporting_maj_statut(:'did', 'acceptee', '2026-12-01T10:02:00Z', null, 'simulateur:evt-1'), 'événement rejoué ignoré');
select verifier(_ereporting_maj_statut(:'did', 'rejetee', '2026-12-01T10:05:00Z', 'tardif', null), 'statut tardif historisé');
select verifier((select statut = 'acceptee' and jsonb_array_length(historique) = 6 and tentatives = 2 from ereporting_declarations where id = :'did'), 'statut final conservé');
-- 7) Contenu modifié après acceptation : inchangé sans demande, rectificative sur demande
select verifier(_ereporting_preparer(:'eid', 'transactions', '2026-11-01', '2026-11-10', 'decade', 'simulateur', '{"v":3}'::jsonb, repeat('c', 64), 5, 500, 100, false) = :'did', 'pas de rectification automatique');
select _ereporting_preparer(:'eid', 'transactions', '2026-11-01', '2026-11-10', 'decade', 'simulateur', '{"v":3}'::jsonb, repeat('c', 64), 5, 500, 100, true) as rid \gset
select verifier((select version = 2 and remplace_id = :'did' and statut = 'a_transmettre' from ereporting_declarations where id = :'rid'), 'rectificative : version 2');
-- 8) Rejet définitif au dépôt, puis nouvelle version
select _ereporting_echec_depot(:'rid', 'Format refusé', true);
select verifier((select statut = 'rejetee' from ereporting_declarations where id = :'rid'), 'rejet définitif');
select _ereporting_preparer(:'eid', 'transactions', '2026-11-01', '2026-11-10', 'decade', 'simulateur', '{"v":3}'::jsonb, repeat('c', 64), 5, 500, 100, false) as nid \gset
select verifier((select version = 3 and remplace_id = :'rid' from ereporting_declarations where id = :'nid'), 'nouvelle version après rejet');
-- une seule version en attente par période (refus attendu : index unique)
insert into ereporting_declarations(entreprise_id, flux, debut, fin, frequence, version, fournisseur, donnees, empreinte)
  values (:'eid', 'transactions', '2026-11-01', '2026-11-10', 'decade', 9, 'simulateur', '{}', :e1);
-- version remplacée d'une autre entreprise (refus attendu)
insert into ereporting_declarations(entreprise_id, flux, debut, fin, frequence, version, remplace_id, fournisseur, donnees, empreinte)
  values (:'eid2', 'transactions', '2026-11-01', '2026-11-10', 'decade', 1, :'did', 'simulateur', '{}', :e1);
reset role;
-- 9) Lecture : membres et expert-comptable ; isolement
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select verifier((select count(*) from ereporting_declarations) = 3, 'comptable : lecture');
update ereporting_declarations set statut = 'acceptee' where id = :'nid';
select verifier((select statut from ereporting_declarations where id = :'nid') = 'a_transmettre', 'statut inchangé par l''utilisateur');
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select verifier(demander_ereporting(:'eid', 'transactions', '2026-11-01', '2026-11-10') = :'nid', 'demande : dernière version');
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select verifier((select count(*) from ereporting_declarations) = 0, 'isolement des déclarations');
reset role;
set role anon;
select count(*) from ereporting_declarations;
