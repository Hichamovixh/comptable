-- =====================================================================
-- Version du schéma attendue par le code : 28 (migrations 0001 → 0028).
-- Contrôlée par /api/sante (src/lib/sante.ts, VERSION_SCHEMA_ATTENDUE).
-- Chaque nouvelle migration doit redéfinir cette fonction avec son numéro.
-- =====================================================================
create or replace function public.version_schema()
returns integer language sql immutable set search_path = public as $$ select 28 $$;
revoke all on function public.version_schema() from public;
grant execute on function public.version_schema() to anon, authenticated, service_role;
