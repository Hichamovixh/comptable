\set QUIET on
-- Reprise d'une balance N-1 avec plusieurs comptes 512xxx : chaque compte repris devient un compte bancaire de
-- l'entreprise (libellé générique, jamais par défaut), ses à-nouveaux sont sur son propre compte ; un 512 inconnu
-- saisi à la main est refusé ; comptes de reprise propres à chaque entreprise.
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
insert into auth.users values
  ('11111111-1111-1111-1111-111111111111','a@x.fr'),
  ('22222222-2222-2222-2222-222222222222','b@x.fr'),
  ('44444444-4444-4444-4444-444444444444','membre@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as ea \gset
update entreprises set debut_exercice = '2026-01-01', fin_exercice = '2026-12-31' where id = :'ea';
insert into invitations(entreprise_id,email,role) values (:'ea','membre@x.fr','membre');

\set balance '[{"compte":"101300","debit":0,"credit":4200},{"compte":"512000","debit":3500,"credit":0},{"compte":"512100","debit":500,"credit":0},{"compte":"512300","debit":200,"credit":0}]'
select verifier((select (r ->> 'ecritures')::int = 3 from importer_balance_ouverture(:'ea', '2026-01-01', :'balance'::jsonb) r), 'reprise');
select verifier((select array_agg(compte_num || ':' || libelle || ':' || par_defaut::text order by compte_num) from comptes_bancaires where entreprise_id = :'ea')
  = array['512000:Compte principal:true', '512100:Banque (512100):false', '512300:Banque (512300):false'],
  'comptes repris rattachés à l''entreprise');
select verifier((select array_agg(compte_num || ':' || (debit - credit)::text order by compte_num) from soldes(:'ea', '2026-01-01', '2026-12-31') where compte_num like '512%')
  = array['512000:3500.00', '512100:500.00', '512300:200.00'], 'à-nouveaux par compte');
-- Comptes créés ensuite : 5121xx libres (512100 hors de la plage d'attribution)
select creer_compte_bancaire(:'ea', 'Qonto', '', '', '') as qonto \gset
select verifier((select compte_num = '512101' from comptes_bancaires where id = :'qonto'), 'attribution 512101');

-- Membre : OD sur un compte repris acceptée ; 512 inconnu (même en à-nouveaux) refusé
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select verifier(accepter_invitations() = 1, 'membre invité');
insert into ecritures_od(entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant)
  values (:'ea', '2026-02-01', 'BQ', 'Frais', '627000', '512300', 5);
insert into ecritures_od(entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant)
  values (:'ea', '2026-02-01', 'AN', 'À-nouveau manuel', '512400', '101300', 5);
insert into ecritures_od(entreprise_id, date_ecriture, journal, libelle, compte_debit, compte_credit, montant)
  values (:'ea', '2026-02-01', 'OD', 'Inconnu', '512150', '101300', 5);
select verifier((select count(*) = 1 from ecritures_od where libelle = 'Frais'), 'OD sur compte repris');
select verifier(not exists (select 1 from comptes_bancaires where compte_num = '512400'), 'aucun compte créé hors reprise');

-- Remplacement de la reprise : les comptes déjà créés restent (archivables, supprimables s'ils sont vides)
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
delete from ecritures_od where libelle = 'Frais';
select verifier((importer_balance_ouverture(:'ea', '2026-01-01',
  '[{"compte":"101300","debit":0,"credit":1000},{"compte":"512000","debit":1000,"credit":0}]'::jsonb, true) ->> 'remplacees')::int = 3, 'remplacement');
select id as c512300 from comptes_bancaires where entreprise_id = :'ea' and compte_num = '512300' \gset
select supprimer_compte_bancaire(:'c512300');
select verifier(not exists (select 1 from comptes_bancaires where id = :'c512300'), 'compte repris vide supprimé');

-- B : sa propre reprise crée son propre 512100
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select creer_entreprise('Bêta Studio','732829320') as eb \gset
update entreprises set debut_exercice = '2026-01-01', fin_exercice = '2026-12-31' where id = :'eb';
select verifier((select (r ->> 'ecritures')::int >= 1 from importer_balance_ouverture(:'eb', '2026-01-01',
  '[{"compte":"101300","debit":0,"credit":100},{"compte":"512100","debit":100,"credit":0}]'::jsonb) r), 'reprise B');
select verifier((select count(*) = 2 from comptes_bancaires), 'B voit ses deux comptes');
select verifier((select count(*) = 1 from comptes_bancaires where compte_num = '512100'), 'B : son propre 512100');
