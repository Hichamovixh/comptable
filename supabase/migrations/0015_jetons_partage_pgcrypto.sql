-- Correctif : génération des jetons de partage sur Supabase.
--
-- Sur Supabase, pgcrypto est préinstallé dans le schéma « extensions » : le
-- « create extension if not exists pgcrypto » de 0001 ne fait rien, et gen_random_bytes()
-- est introuvable depuis les fonctions dont le search_path est limité à « public ».
-- Conséquence : « Envoyer » un devis ou une facture échouait (function gen_random_bytes(integer)
-- does not exist), ainsi que l'envoi automatique des factures récurrentes.
--
-- On ajoute « extensions » au search_path des deux fonctions concernées (sans effet sur un
-- Postgres où pgcrypto est dans « public » : un schéma absent du search_path est ignoré).

alter function public.creer_partage(text, uuid) set search_path = public, extensions;
alter function public._creer_partage(text, uuid, uuid) set search_path = public, extensions;
