\set QUIET on
-- Factures reçues : devise étrangère et avoirs fournisseurs (0024, sections 4, 7 et 8)
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'),('22222222-2222-2222-2222-222222222222','c@x.fr');
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
grant usage on schema public to service_role; grant all on all tables in schema public to service_role;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as eid \gset
reset role;
insert into membres(entreprise_id, user_id, role, email) values (:'eid', '22222222-2222-2222-2222-222222222222', 'comptable', 'c@x.fr');
set role service_role;
-- 1) Enregistrement : taux fourni par la facture, rattachement de l'avoir à sa facture d'origine
select _pa_enregistrer_facture_recue(:'eid', 'simulateur', 'R-USD-1', '{"fournisseur_nom":"US Cloud","numero":"INV-9","devise":"USD","date_emission":"2026-11-03",
  "total_ht":100,"total_tva":20,"total_ttc":120,"taux_change":0.92}'::jsonb, null, null) as rusd \gset
select _pa_enregistrer_facture_recue(:'eid', 'simulateur', 'R-GBP-1', '{"fournisseur_nom":"UK Ltd","numero":"G-1","devise":"GBP","date_emission":"2026-11-04",
  "total_ht":50,"total_tva":10,"total_ttc":60,"taux_change":-3}'::jsonb, null, null) as rgbp \gset
select verifier((select taux_change is null from factures_recues where id = :'rgbp'), 'taux hors bornes ignoré');
select _pa_enregistrer_facture_recue(:'eid', 'simulateur', 'R-F-1', '{"fournisseur_nom":"Imprimerie","fournisseur_siren":"900000027","numero":"F-100",
  "date_emission":"2026-11-02","total_ht":200,"total_tva":40,"total_ttc":240}'::jsonb, null, null) as rorig \gset
select _pa_enregistrer_facture_recue(:'eid', 'simulateur', 'R-AV-1', '{"fournisseur_nom":"Imprimerie","fournisseur_siren":"900000027","numero":"AV-7",
  "type_document":"381","facture_origine_numero":"F-100","date_emission":"2026-11-20","total_ht":50,"total_tva":10,"total_ttc":60}'::jsonb, null, null) as rav \gset
select verifier((select facture_origine_id = :'rorig' and facture_origine_numero = 'F-100' from factures_recues where id = :'rav'), 'avoir rattaché à la facture d''origine');
select _pa_enregistrer_facture_recue(:'eid', 'simulateur', 'R-AV-2', '{"fournisseur_nom":"Autre","fournisseur_siren":"900000035","numero":"AV-8",
  "type_document":"381","facture_origine_numero":"F-100","date_emission":"2026-11-21","total_ht":-30,"total_tva":-6,"total_ttc":-36,"devise":"CHF"}'::jsonb, null, null) as rav2 \gset
select verifier((select facture_origine_id is null from factures_recues where id = :'rav2'), 'autre fournisseur : pas de rattachement');
reset role;
-- 2) Devise : taux fourni utilisé, conversion en euros
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select accepter_facture_recue(:'rusd', '651000', null, null) as dusd \gset
select verifier((select montant_ht = 92 and montant_tva = 18.40 and libelle like '%120.00 USD au taux de 0.92 €%' from depenses where id = :'dusd'), 'dépense en euros au taux fourni');
select verifier((select taux_change_applique = 0.92 from factures_recues where id = :'rusd'), 'taux appliqué noté');
-- sans taux fourni ni saisi, taux invalide (refus attendus)
select accepter_facture_recue(:'rgbp', '651000', null, null);
select accepter_facture_recue(:'rgbp', '651000', null, null, 0);
select accepter_facture_recue(:'rgbp', '651000', null, null, 1.17) as dgbp \gset
select verifier((select montant_ht = 58.50 and montant_tva = 11.70 from depenses where id = :'dgbp'), 'taux saisi à l''acceptation');
-- 3) Avoir : refusé par l'acceptation des factures, accepté en opérations diverses
select accepter_facture_recue(:'rav', '604000', null, null);
select accepter_facture_recue(:'rorig', '606400', null, null) as dorig \gset
-- document qui n'est pas un avoir, catégorie invalide ou immobilisation (refus attendus)
select accepter_avoir_recu(:'rusd', '604000', null);
select accepter_avoir_recu(:'rav', '411000', null);
select accepter_avoir_recu(:'rav', '218300', null);
-- expert-comptable (refus attendu)
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select accepter_avoir_recu(:'rav', '606400', null);
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select accepter_avoir_recu(:'rav', '606400', null) as od \gset
select verifier((select count(*) = 2 and sum(montant) = 60 from ecritures_od where piece_ref = 'AVF-AV-7'), 'deux écritures : HT et TVA');
select verifier((select compte_debit = '401000' and compte_credit = '606400' and montant = 50 and libelle like '%sur facture F-100%'
                 from ecritures_od where id = :'od'), 'contre-passation de la charge');
select verifier((select compte_credit = '445660' and montant = 10 from ecritures_od where piece_ref = 'AVF-AV-7' and id <> :'od'), 'TVA déductible reversée');
select verifier((select statut = 'acceptee' and avoir_piece_ref = 'AVF-AV-7' and depense_id is null from factures_recues where id = :'rav'), 'avoir accepté');
select verifier((select sum(debit) = sum(credit) from ecritures where entreprise_id = :'eid'), 'écritures équilibrées');
select verifier((select sum(credit) - sum(debit) = 50 from ecritures where entreprise_id = :'eid' and compte_num = '606400' and journal_code = 'OD'), 'charge diminuée');
-- déjà traité (refus attendu)
select accepter_avoir_recu(:'rav', '606400', null);
-- 4) Avoir en devise, montants négatifs : taux requis (refus attendu), puis ramené au positif et converti
select accepter_avoir_recu(:'rav2', '622600', null);
select accepter_avoir_recu(:'rav2', '622600', 1.05);
select verifier((select sum(montant) = 37.80 from ecritures_od where piece_ref = 'AVF-AV-8'), 'avoir en CHF converti');
-- 5) Franchise en base : une seule écriture TTC (TVA non récupérable)
reset role;
set role service_role;
select _pa_enregistrer_facture_recue(:'eid', 'simulateur', 'R-AV-3', '{"fournisseur_nom":"Imprimerie","numero":"AV-9","type_document":"381",
  "date_emission":"2026-11-22","total_ht":10,"total_tva":2,"total_ttc":12}'::jsonb, null, null) as rav3 \gset
reset role;
set role authenticated;
update entreprises set regime_tva = 'franchise' where id = :'eid';
select accepter_avoir_recu(:'rav3', '606400', null);
select verifier((select count(*) = 1 and sum(montant) = 12 from ecritures_od where piece_ref = 'AVF-AV-9'), 'franchise : TTC sur la charge');
-- 6) Fonction interne non exécutable par les utilisateurs (refus attendu)
select _taux_change_recue(r, 1) from factures_recues r limit 1;
