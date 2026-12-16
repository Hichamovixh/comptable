\set QUIET on
-- Facture électronique : factures reçues, traitement par l'utilisateur, fichiers (0020, sections 3, 7 et 8)
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'),('22222222-2222-2222-2222-222222222222','c@x.fr'),
  ('33333333-3333-3333-3333-333333333333','b@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
grant usage on schema storage to authenticated, service_role, anon;
grant select, insert, update, delete on storage.objects to authenticated, service_role;
grant usage on schema public to service_role; grant all on all tables in schema public to service_role;
grant usage on schema public to anon;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
insert into pa_parametres(entreprise_id, active) values (:'eid', true);
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select creer_entreprise('Autre SAS','732829320') as eid2 \gset
reset role;
insert into membres(entreprise_id, user_id, role, email) values (:'eid', '22222222-2222-2222-2222-222222222222', 'comptable', 'c@x.fr');
-- 1) Le serveur enregistre (une seule fois) une facture reçue et son fichier
set role service_role;
insert into storage.objects(bucket_id, name) values ('factures_recues', :'eid' || '/2026/a.pdf');
select _pa_enregistrer_facture_recue(:'eid', 'simulateur', 'SIM-RECUE-1',
  '{"fournisseur_nom":"Nuage Hébergement","fournisseur_siren":"900000019","numero":"F-1","date_emission":"2026-12-10",
    "total_ht":41.90,"total_tva":8.38,"total_ttc":50.28,"ventilation_tva":[{"taux":20,"base_ht":41.9,"tva":8.38}],"lignes":[]}'::jsonb,
  :'eid' || '/2026/a.pdf', 'application/pdf') as rid \gset
select verifier(_pa_enregistrer_facture_recue(:'eid', 'simulateur', 'SIM-RECUE-1', '{"fournisseur_nom":"X","numero":"F-1"}'::jsonb, null, null) = :'rid', 'idempotent');
select _pa_enregistrer_facture_recue(:'eid', 'simulateur', 'SIM-RECUE-2', '{"fournisseur_nom":"Avocat","numero":"F-2","total_ht":100,"total_tva":20,"total_ttc":120}'::jsonb, null, null) as rid2 \gset
select _pa_enregistrer_facture_recue(:'eid', 'simulateur', 'SIM-RECUE-3', '{"fournisseur_nom":"Fournisseur","numero":"AV-1","type_document":"381","total_ht":10,"total_tva":2,"total_ttc":12}'::jsonb, null, null) as rav \gset
-- chemin de fichier hors du dossier de l'entreprise (refus attendu)
select _pa_enregistrer_facture_recue(:'eid', 'simulateur', 'SIM-RECUE-4', '{"fournisseur_nom":"X","numero":"F-4"}'::jsonb, :'eid2' || '/2026/b.pdf', 'application/pdf');
reset role;
-- 2) Utilisateurs : aucune écriture directe du contenu ni du fichier
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select verifier((select count(*) from factures_recues) = 3, 'lecture par le membre');
update factures_recues set total_ht = 1 where id = :'rid';
delete from factures_recues where id = :'rid';
select verifier((select total_ht from factures_recues where id = :'rid') = 41.90, 'contenu inchangé');
-- insertion directe (refus attendu)
insert into factures_recues(entreprise_id, fournisseur_pa, identifiant_pa, fournisseur_nom, numero) values (:'eid', 'simulateur', 'faux', 'Faux', 'F-0');
-- fonction interne (refus attendu)
select _pa_enregistrer_facture_recue(:'eid', 'simulateur', 'faux', '{"fournisseur_nom":"F","numero":"1"}'::jsonb, null, null);
-- dépôt de fichier dans le bucket (refus attendu)
insert into storage.objects(bucket_id, name) values ('factures_recues', :'eid' || '/2026/faux.pdf');
select verifier((select count(*) from storage.objects where bucket_id = 'factures_recues') = 1, 'fichier lisible par le membre');
-- 3) Expert-comptable : lit, ne traite pas (refus attendus)
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select verifier((select count(*) from factures_recues) = 3, 'lecture par le comptable');
select verifier((select count(*) from storage.objects where bucket_id = 'factures_recues') = 1, 'fichier lisible par le comptable');
select accepter_facture_recue(:'rid', '651000', null, null);
select refuser_facture_recue(:'rid', 'Non commandée');
-- 4) Autre entreprise : ni lecture ni traitement (refus attendu)
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select verifier((select count(*) from factures_recues) = 0, 'isolement : factures reçues');
select verifier((select count(*) from storage.objects where bucket_id = 'factures_recues') = 0, 'isolement : fichiers');
select accepter_facture_recue(:'rid', '651000', null, null);
reset role;
-- 5) anon : aucun accès (refus attendus)
set role anon;
select count(*) from factures_recues;
select accepter_facture_recue(:'rid', '651000', null, null);
reset role;
-- 6) Acceptation → dépense pré-remplie, dans la même transaction
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
-- catégorie invalide (refus attendu)
select accepter_facture_recue(:'rid', '411000', null, null);
-- justificatif hors du dossier de l'entreprise (refus attendu)
select accepter_facture_recue(:'rid', '651000', null, :'eid2' || '/2026/x.pdf');
select verifier((select count(*) from depenses) = 0, 'aucune dépense après les refus');
select accepter_facture_recue(:'rid', '651000', '2026-12-12', :'eid' || '/2026/justif.pdf') as did \gset
select verifier((select fournisseur = 'Nuage Hébergement' and montant_ht = 41.90 and montant_tva = 8.38 and compte = '651000'
                 and date_depense = '2026-12-10' and date_paiement = '2026-12-12' and justificatif_path = :'eid' || '/2026/justif.pdf'
                 from depenses where id = :'did'), 'dépense pré-remplie');
select verifier((select statut = 'acceptee' and depense_id = :'did' and traitee_par = '11111111-1111-1111-1111-111111111111'
                 from factures_recues where id = :'rid'), 'facture acceptée et liée');
-- déjà traitée (refus attendu)
select accepter_facture_recue(:'rid', '651000', null, null);
-- avoir fournisseur : saisie manuelle (refus attendu)
select accepter_facture_recue(:'rav', '604000', null, null);
-- 7) Refus : motif obligatoire (refus attendu), puis refus enregistré
select refuser_facture_recue(:'rid2', ' ');
select refuser_facture_recue(:'rid2', 'Prestation non commandée');
select verifier((select statut = 'refusee' and motif_refus = 'Prestation non commandée' from factures_recues where id = :'rid2'), 'refus enregistré');
select verifier((select count(*) from depenses) = 1, 'un refus ne crée pas de dépense');
reset role;
-- 8) Réponse au fournisseur notée par le serveur seulement
set role service_role;
select _pa_noter_reponse_recue(:'rid2', null);
select verifier((select reponse_pa_le is not null from factures_recues where id = :'rid2'), 'réponse transmise notée');
-- facture pas encore traitée (refus attendu)
select _pa_noter_reponse_recue(:'rav', null);
reset role;
-- 9) Franchise en base : TVA comptée dans la charge
set role authenticated;
update entreprises set regime_tva = 'franchise' where id = :'eid';
reset role;
set role service_role;
select _pa_enregistrer_facture_recue(:'eid', 'simulateur', 'SIM-RECUE-5', '{"fournisseur_nom":"Imprimerie","numero":"F-5","date_emission":"2026-12-11","total_ht":100,"total_tva":20,"total_ttc":120}'::jsonb, null, null) as rid5 \gset
reset role;
set role authenticated;
select accepter_facture_recue(:'rid5', '606400', null, null) as did5 \gset
select verifier((select montant_ht = 120 and montant_tva = 0 from depenses where id = :'did5'), 'franchise : TVA non récupérable');
