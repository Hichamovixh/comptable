\set QUIET on
-- Reprise d'une balance N-1 (importer_balance_ouverture) : équilibre exigé, classes 6/7 regroupées dans le résultat,
-- comptes créés sous une racine connue, écritures AN équilibrées, bilan d'ouverture correct, remplacement explicite,
-- refus après d'autres opérations ou en période clôturée, réservée aux administrateurs, isolement.
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
insert into auth.users values
  ('11111111-1111-1111-1111-111111111111','a@x.fr'),
  ('22222222-2222-2222-2222-222222222222','b@x.fr'),
  ('33333333-3333-3333-3333-333333333333','cabinet@x.fr'),
  ('44444444-4444-4444-4444-444444444444','membre@x.fr');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as ea \gset
update entreprises set debut_exercice = '2026-01-01', fin_exercice = '2026-12-31' where id = :'ea';
insert into invitations(entreprise_id,email,role) values (:'ea','cabinet@x.fr','comptable'), (:'ea','membre@x.fr','membre');

\set balance '[{"ligne":2,"compte":"101300","debit":0,"credit":1000},{"ligne":3,"compte":"512000","debit":3500,"credit":0},{"ligne":4,"compte":"512100","debit":500,"credit":0},{"ligne":5,"compte":"411000","debit":1200,"credit":0},{"ligne":6,"compte":"401000","debit":0,"credit":700},{"ligne":7,"compte":"455000","debit":0,"credit":500},{"ligne":8,"compte":"706000","debit":0,"credit":10000},{"ligne":9,"compte":"604000","debit":7000,"credit":0}]'

-- Déséquilibre, compte invalide, classe 8, compte sans racine connue : refusés sans rien écrire
select importer_balance_ouverture(:'ea', '2026-01-01', '[{"compte":"512000","debit":100,"credit":0},{"compte":"101300","debit":0,"credit":99.99}]'::jsonb);
select importer_balance_ouverture(:'ea', '2026-01-01', '[{"ligne":4,"compte":"5120","debit":100,"credit":0}]'::jsonb);
select importer_balance_ouverture(:'ea', '2026-01-01', '[{"ligne":5,"compte":"801000","debit":100,"credit":0},{"compte":"101300","debit":0,"credit":100}]'::jsonb);
select importer_balance_ouverture(:'ea', '2026-01-01', '[{"compte":"391000","debit":100,"credit":0},{"compte":"101300","debit":0,"credit":100}]'::jsonb);
select importer_balance_ouverture(:'ea', '2026-01-01', '[{"compte":"512000","debit":-5,"credit":0}]'::jsonb);
select verifier(not exists (select 1 from ecritures_od), 'aucune écriture après refus');
select verifier(not exists (select 1 from plan_comptes where numero = '391000'), 'compte sans racine non créé');

-- Reprise valide
select verifier((select (r ->> 'total')::numeric = 12200 and (r ->> 'resultat')::numeric = 3000 and (r ->> 'comptes_crees')::int = 1
                   and (r ->> 'comptes')::int = 7
                 from importer_balance_ouverture(:'ea', '2026-01-01', :'balance'::jsonb) r), 'reprise');
select verifier((select libelle like 'Banque (512100)' from plan_comptes where numero = '512100'), 'compte créé sous la racine 512');
select verifier((select count(*) = count(*) filter (where journal = 'AN' and piece_ref = 'REPRISE-2026' and date_ecriture = '2026-01-01')
                 from ecritures_od), 'écritures AN datées du 1er jour');
select verifier((select sum(debit) = sum(credit) from ecritures where entreprise_id = :'ea'), 'journal équilibré');
select verifier((select array_agg(compte_num || ':' || (debit - credit)::text order by compte_num)
                 from soldes(:'ea', '2026-01-01', '2026-12-31'))
  = array['101300:-1000.00', '120000:-3000.00', '401000:-700.00', '411000:1200.00', '455000:-500.00', '512000:3500.00', '512100:500.00'],
  'soldes repris, résultat N-1 en 120000, aucune charge ni produit sur l''exercice');
-- Exercice suivant : à-nouveaux calculés depuis la reprise
select verifier((select count(*) = 7 from soldes_ouverture(:'ea', '2027-01-01')), 'à-nouveaux 2027');

-- Seconde reprise : refusée sans « remplacer », acceptée avec (perte → 129000)
select importer_balance_ouverture(:'ea', '2026-01-01', :'balance'::jsonb);
select verifier((importer_balance_ouverture(:'ea', '2026-01-01',
  '[{"compte":"101300","debit":0,"credit":1000},{"compte":"512000","debit":800,"credit":0},{"compte":"601000","debit":300,"credit":0},{"compte":"706000","debit":0,"credit":100}]'::jsonb, true)
  ->> 'remplacees')::int > 0, 'remplacement');
select verifier((select array_agg(compte_num || ':' || (debit - credit)::text order by compte_num) from soldes(:'ea', '2026-01-01', '2026-12-31'))
  = array['101300:-1000.00', '129000:200.00', '512000:800.00'], 'perte reprise en 129000');

-- Membre non administrateur et expert-comptable : refusés
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select verifier(accepter_invitations() = 1, 'membre invité');
select importer_balance_ouverture(:'ea', '2026-01-01', :'balance'::jsonb, true);
select annuler_reprise_balance(:'ea');
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select verifier(accepter_invitations() = 1, 'cabinet invité');
select importer_balance_ouverture(:'ea', '2026-01-01', :'balance'::jsonb, true);
select verifier((select count(*) from ecritures_od) = 2, 'le comptable lit les écritures de reprise');

-- Isolement
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select creer_entreprise('Bêta Studio','732829320') as eb \gset
select importer_balance_ouverture(:'ea', '2026-01-01', :'balance'::jsonb, true);
select annuler_reprise_balance(:'ea');
select verifier((select count(*) from ecritures_od) = 0, 'B ne voit pas les écritures de A');
-- B a déjà une opération en 2026 : reprise au 1er janvier 2026 refusée
update entreprises set debut_exercice = '2026-01-01', fin_exercice = '2026-12-31' where id = :'eb';
insert into depenses(entreprise_id, fournisseur, compte, montant_ht, montant_tva, date_depense)
  values (:'eb','Papeterie','606400',100,20,'2025-12-15');
select importer_balance_ouverture(:'eb', '2026-01-01', '[{"compte":"512000","debit":100,"credit":0},{"compte":"101300","debit":0,"credit":100}]'::jsonb);

-- A : annulation, puis exercice 2025 clôturé → reprise datée dans 2025 refusée (période verrouillée)
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select verifier(annuler_reprise_balance(:'ea') = 2, 'annulation');
select verifier(not exists (select 1 from ecritures_od), 'reprise annulée');
select verifier(cloturer_exercice(:'ea', '2025-01-01', '2025-12-31') = 0, 'clôture 2025');
select importer_balance_ouverture(:'ea', '2025-01-01', :'balance'::jsonb);
select verifier(not exists (select 1 from ecritures_od), 'rien en période clôturée');

-- Anonyme
reset role;
set role anon;
select importer_balance_ouverture(:'ea', '2027-01-01', :'balance'::jsonb);
