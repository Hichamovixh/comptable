-- Simule auth/storage Supabase sur un Postgres vierge (tests locaux uniquement, NE PAS exécuter sur Supabase).
-- Base de test : compta_test par défaut, ou psql -v base=autre_nom (plusieurs exécutions en parallèle)
\if :{?base}
\else
  \set base compta_test
\endif
drop database if exists :"base";
create database :"base";
\c :"base"
do $$ begin if not exists (select 1 from pg_roles where rolname=$q$authenticated$q$) then create role authenticated nologin; create role anon nologin; create role service_role nologin bypassrls; end if; end $$;
-- Comme sur Supabase : pgcrypto est préinstallé dans le schéma « extensions », hors du search_path
-- « public » des fonctions (le « create extension if not exists pgcrypto » de 0001 ne fait alors rien).
create schema extensions; create extension pgcrypto schema extensions;
grant usage on schema extensions to authenticated, anon, service_role;
create schema auth; create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
create schema storage;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid(), bucket_id text, name text);
create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name,'/') $$;
alter table storage.objects enable row level security;
grant usage on schema public to authenticated;
alter default privileges in schema public grant all on tables to authenticated;
-- Comme Supabase : EXECUTE accordé par défaut à anon, authenticated et service_role sur les nouvelles fonctions
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
