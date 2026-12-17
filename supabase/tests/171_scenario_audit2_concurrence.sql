\set QUIET on
-- Audit 2 : doubles clics et requêtes simultanées. Une seconde session psql (lancée en arrière-plan) rejoue la même
-- action pendant que la première transaction est encore ouverte.
-- Avant 0023 : aucune sérialisation. Reprise de balance faite deux fois (à-nouveaux doublés), clients importés en
-- double, encaissements cumulés au-delà du TTC de la facture.
-- Après : la seconde session attend la fin de la première (verrou transactionnel), puis voit son résultat
-- (reprise déjà faite, clients existants ignorés, reste dû nul).
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
-- Session concurrente : en attente d'un verrou ?
create function public.concurrente_bloquee() returns boolean language sql as $$
  select exists (select 1 from pg_stat_activity where datname = current_database() and application_name = 'audit2_concurrente'
                 and wait_event_type = 'Lock') $$;
-- Attend la fin de la session concurrente (10 s au plus)
create function public.attendre_concurrente() returns void language plpgsql as $$
begin
  for i in 1..100 loop
    exit when not exists (select 1 from pg_stat_activity where datname = current_database() and application_name = 'audit2_concurrente');
    perform pg_sleep(0.1);
  end loop;
end $$;
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@x.fr');
select current_database() as base \gset
\setenv BASE_AUDIT :base

set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select creer_entreprise('HD Conseil','552032534') as ea \gset
update entreprises set debut_exercice = '2026-01-01', fin_exercice = '2026-12-31' where id = :'ea';
insert into clients(entreprise_id, nom) values (:'ea','ACME') returning id as cid \gset
insert into factures(entreprise_id, client_id, lignes)
  values (:'ea', :'cid', '[{"designation":"Audit","quantite":1,"unite":"j","prix_unitaire_ht":100,"taux_tva":20}]') returning id as fid \gset
select numero is not null as emise from emettre_facture(:'fid', '2026-03-02') \gset
reset role;
\setenv EA :ea
\setenv FID :fid

-- 1) Reprise de balance envoyée deux fois (double clic)
begin;
set local role authenticated;
set local request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select importer_balance_ouverture(:'ea', '2026-01-01',
  '[{"compte":"512000","debit":1000,"credit":0},{"compte":"101300","debit":0,"credit":1000}]'::jsonb) is not null as r1 \gset
\! (PGAPPNAME=audit2_concurrente psql -X -q -d "$BASE_AUDIT" -c "set role authenticated" -c "set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111'" -c "select importer_balance_ouverture('$EA'::uuid, '2026-01-01', jsonb_build_array(jsonb_build_object('compte','512000','debit',1000,'credit',0), jsonb_build_object('compte','101300','debit',0,'credit',1000)))" >/dev/null 2>&1 &)
reset role;
select pg_sleep(1.5);
select concurrente_bloquee() as bloquee \gset
commit;
select attendre_concurrente();
select verifier(:'bloquee'::boolean, 'reprise : la seconde session a attendu la première');
select verifier((select count(*) from ecritures_od where entreprise_id = :'ea' and piece_ref = 'REPRISE-2026') = 1, 'reprise faite une seule fois');
select verifier((select sum(debit) from ecritures where entreprise_id = :'ea' and compte_num = '512000') = 1000, 'banque non doublée');

-- 2) Import de clients envoyé deux fois
begin;
set local role authenticated;
set local request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select importer_clients(:'ea', '[{"nom":"Durand SARL"},{"nom":"Martin SAS"}]'::jsonb) is not null as i1 \gset
\! (PGAPPNAME=audit2_concurrente psql -X -q -d "$BASE_AUDIT" -c "set role authenticated" -c "set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111'" -c "select importer_clients('$EA'::uuid, jsonb_build_array(jsonb_build_object('nom','Durand SARL'), jsonb_build_object('nom','Martin SAS')))" >/dev/null 2>&1 &)
reset role;
select pg_sleep(1.5);
select concurrente_bloquee() as bloquee \gset
commit;
select attendre_concurrente();
select verifier(:'bloquee'::boolean, 'import : la seconde session a attendu la première');
select verifier((select count(*) from clients where entreprise_id = :'ea' and nom in ('Durand SARL', 'Martin SAS')) = 2, 'clients importés une seule fois');

-- 3) Deux encaissements simultanés du solde (deux onglets, double clic)
begin;
set local role authenticated;
set local request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into paiements(entreprise_id, facture_id, montant, date_paiement) values (:'ea', :'fid', 120, '2026-03-10');
\! (PGAPPNAME=audit2_concurrente psql -X -q -d "$BASE_AUDIT" -c "set role authenticated" -c "set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111'" -c "insert into paiements(entreprise_id, facture_id, montant, date_paiement) values ('$EA', '$FID', 120, '2026-03-10')" >/dev/null 2>&1 &)
reset role;
select pg_sleep(1.5);
select concurrente_bloquee() as bloquee \gset
commit;
select attendre_concurrente();
select verifier(:'bloquee'::boolean, 'encaissement : la seconde session a attendu la première');
select verifier((select sum(montant) from paiements where facture_id = :'fid') = 120, 'encaissé au plus le TTC');
