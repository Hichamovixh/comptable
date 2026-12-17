\set QUIET on
-- Audit 2 : reprise de balance et imports CSV.
-- Avant 0023 :
--  * la reprise pouvait être datée de n'importe quel jour (à-nouveaux au milieu d'un exercice : bilan d'ouverture
--    et FEC faux) ;
--  * un membre (non administrateur) modifiait ou supprimait les écritures de reprise directement dans la table,
--    alors que la reprise et son annulation sont réservées aux administrateurs ;
--  * une valeur commençant par « = », « + », « - » ou « @ » (formule de tableur) était importée telle quelle, puis
--    restituée dans les exports (FEC) ouverts dans un tableur.
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr'),('44444444-4444-4444-4444-444444444444','membre@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as ea \gset
update entreprises set debut_exercice = '2026-01-01', fin_exercice = '2026-12-31' where id = :'ea';
insert into invitations(entreprise_id,email,role) values (:'ea','membre@x.fr','membre');
\set balance '[{"compte":"512000","debit":1000,"credit":0},{"compte":"101300","debit":0,"credit":1000}]'

-- 1) Date de reprise : premier jour d'un exercice uniquement (refus attendu le 15 mars)
select importer_balance_ouverture(:'ea', '2026-03-15', :'balance'::jsonb);
select verifier(not exists (select 1 from ecritures_od), 'aucune écriture au 15 mars');
-- Premier jour de l'exercice, ou de l'exercice suivant (anniversaire) : accepté
select verifier(importer_balance_ouverture(:'ea', '2026-01-01', :'balance'::jsonb) is not null, 'reprise au 1er janvier');
-- Premier exercice long (du 15/03/2025 au 31/12/2026) : début du premier exercice ou lendemain d'une fin d'exercice
select verifier(annuler_reprise_balance(:'ea') = 1, 'annulation');
update entreprises set debut_exercice = '2025-03-15', fin_exercice = '2026-12-31' where id = :'ea';
select verifier(importer_balance_ouverture(:'ea', '2025-03-15', :'balance'::jsonb) is not null, 'début du premier exercice');
select verifier(importer_balance_ouverture(:'ea', '2027-01-01', :'balance'::jsonb, true) is not null, 'début de l''exercice suivant');
select importer_balance_ouverture(:'ea', '2026-03-15', :'balance'::jsonb, true);
select verifier((select min(date_ecriture) from ecritures_od) = '2027-01-01', 'reprise inchangée après refus');

-- 2) Écritures de reprise : ni modifiées ni supprimées directement, même par un administrateur (refus attendus)
update ecritures_od set montant = 1 where piece_ref like 'REPRISE-%';
delete from ecritures_od where piece_ref like 'REPRISE-%';
insert into ecritures_od(entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant, piece_ref)
  values (:'ea', '2027-01-01', 'AN', 'Fausse reprise', '512000', '101300', 50, 'REPRISE-2027');
-- Membre non administrateur : pas davantage (refus attendus)
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select verifier(accepter_invitations() = 1, 'membre invité');
delete from ecritures_od where piece_ref like 'REPRISE-%';
update ecritures_od set compte_debit = '411000' where piece_ref like 'REPRISE-%';
select verifier((select count(*) = 1 and sum(montant) = 1000 from ecritures_od where piece_ref like 'REPRISE-%'), 'reprise intacte');
-- Une OD ordinaire du journal AN reste possible (saisie manuelle d'à-nouveaux)
insert into ecritures_od(entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant, piece_ref)
  values (:'ea', '2027-01-01', 'AN', 'À-nouveau manuel', '512000', '101300', 10, 'AN-MANUEL');
-- L'administrateur annule la reprise par la fonction dédiée : l'OD manuelle est conservée
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select verifier(annuler_reprise_balance(:'ea') = 1, 'annulation par la fonction');
select verifier((select count(*) from ecritures_od) = 1, 'OD manuelle conservée');

-- 3) Formules de tableur refusées à l'import (refus attendus), valeurs légitimes acceptées
select importer_clients(:'ea', '[{"ligne":2,"nom":"=HYPERLINK(\"http://x\",\"Cliquez\")"}]'::jsonb);
select importer_clients(:'ea', '[{"ligne":3,"nom":"ACME","ville":"@SUM(1+1)"}]'::jsonb);
select importer_clients(:'ea', '[{"ligne":4,"nom":"ACME","adresse":"+cmd|'' /C calc''!A0"}]'::jsonb);
select importer_articles(:'ea', '[{"ligne":5,"designation":"-2+3+cmd|'' /C calc''!A0","prix_unitaire_ht":1,"taux_tva":20}]'::jsonb);
select verifier((select count(*) from clients where entreprise_id = :'ea') = 0, 'aucun client importé');
select verifier((importer_clients(:'ea', '[{"nom":"ACME","telephone":"+33 1 23 45 67 89","adresse":"12 rue de la Paix - Bât. B"}]'::jsonb) ->> 'crees')::int = 1,
  'téléphone international et adresse légitimes');
select verifier((importer_articles(:'ea', '[{"designation":"Audit = conseil","prix_unitaire_ht":1,"taux_tva":20}]'::jsonb) ->> 'crees')::int = 1,
  '« = » au milieu du texte accepté');
