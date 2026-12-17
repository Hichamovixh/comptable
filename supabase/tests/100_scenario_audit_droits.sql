\set QUIET on
-- Droits des fonctions (privilèges par défaut de Supabase simulés par le stub) :
-- aucune fonction SECURITY DEFINER exécutable par anon hors pages publiques,
-- aucune fonction interne « _… » exécutable par anon ou authenticated,
-- search_path fixé sur toute fonction SECURITY DEFINER, RLS sur toutes les tables.
create function public.verifier(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if; end $$;
select verifier(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef and p.prorettype <> 'trigger'::regtype
    and has_function_privilege('anon', p.oid, 'execute')
    and p.proname not in ('document_public', 'repondre_devis_public', 'identite_document_public')),
  'fonction SECURITY DEFINER exécutable par anon');
select verifier(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like '\_%'
    and p.proname <> '_operation_a_traiter' -- SECURITY INVOKER, appelée par les fonctions de rapprochement
    and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))),
  'fonction interne exécutable par un rôle client');
select verifier(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef
    and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')),
  'fonction SECURITY DEFINER sans search_path fixé');
select verifier(not exists (
  select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  'table sans RLS');
-- refus attendus
set role anon;
select maj_abonnement('00000000-0000-0000-0000-000000000000', 'cus_x');
select * from _generer_factures_recurrentes();
reset role; set role authenticated;
select _emettre_facture('00000000-0000-0000-0000-000000000000', current_date);
